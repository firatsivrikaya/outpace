import { randomUUID, createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { addEntry, clearPrice, editEntry, entriesOf, removeEntry, setBalance, setLimits, setOrder, setPrice, setTargets, setUi } from './entries.ts';
import { priceOn } from './pricing.ts';
import { fetchPrices, tick } from './schedule.ts';
import { searchAssets } from './search.ts';
import { view } from './view.ts';
import { backUp } from './backup.ts';
import { openLedger, openMarket } from './db.ts';
import { DEFAULT_PROFILE, parseAssetId, parseDay, todayIn } from './domain.ts';

// Keys such as Alpaca's live in .env.local, which never leaves the machine.
try {
  process.loadEnvFile('.env.local');
} catch {}

const PORT = Number(process.env.PORT ?? 8790);
const DATA = process.env.OUTPACE_DATA ?? 'data';
const BACKUPS = process.env.OUTPACE_BACKUPS ?? `${resolve(DATA)}-backups`;
const WEB = resolve('dist');
const EVERY = 60_000;
const BODY_LIMIT = 10 * 1024 * 1024;
const market = openMarket(join(DATA, 'market.db'));
// Single user for now; a user's ledger is its own file.
const ledger = openLedger(join(DATA, 'users', 'default.db'));

// A pass starts a minute after the last one ends, or at once after a write, and never overlaps itself.
let warm = false;
let running = false;
let again = false;
let timer: ReturnType<typeof setTimeout>;
async function schedule() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  clearTimeout(timer);
  try {
    await tick(market, [ledger]);
    backUp({ 'default.db': ledger, 'market.db': market }, BACKUPS, todayIn(Date.now()));
  } catch (e) {
    console.error('Scheduler pass failed', e);
  }
  warm = true;
  running = false;
  if (again) {
    again = false;
    void schedule();
  } else {
    timer = setTimeout(schedule, EVERY);
  }
}
void schedule();

const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

async function bodyOf(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > BODY_LIMIT) {
      throw new Error('That is too large');
    }
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

// The built web app. Any path that isn't a file is a page of the app.
function serveWeb(path: string, res: ServerResponse) {
  const wanted = resolve(WEB, `.${decodeURIComponent(path)}`);
  const file = wanted.startsWith(WEB + sep) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(WEB, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    return res.end('The web app is not built. Run npm start.');
  }
  // These two decide what an installed app runs, so they're always asked for afresh.
  const fresh = file.endsWith('sw.js') || file.endsWith('index.html') ? { 'Cache-Control': 'no-cache' } : {};
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...fresh });
  createReadStream(file).pipe(res);
}

// With no login, what stops another site in the same browser is that it can't pose as this one. Tailscale serves
// the app under a *.ts.net name.
const HOSTS = /^(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.[\w-]+\.ts\.net)(:\d+)?$/;
const fromHere = ({ host, origin }: IncomingMessage['headers']) => HOSTS.test(host ?? '') && (origin === undefined || new URL(origin).host === host);

createServer(async (req, res) => {
  try {
    const url = new URL(`http://localhost${req.url ?? '/'}`);
    const route = `${req.method} ${url.pathname}`;
    if (!fromHere(req.headers)) {
      return send(res, 403, { error: 'Not allowed from this address' });
    }
    if (route === 'GET /api/v1/assets') {
      return send(res, 200, searchAssets(market, url.searchParams.get('q') ?? ''));
    }
    if (route === 'GET /api/v1/view') {
      if (!warm) {
        return send(res, 503, { error: 'Prices are still loading' }, { 'Retry-After': '5' });
      }
      // The view holds only absolute times, so the same ledger and prices give the same bytes.
      const body = JSON.stringify(view(market, ledger, DEFAULT_PROFILE));
      const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag });
        return res.end();
      }
      return send(res, 200, body, { ETag: etag });
    }
    if (route === 'GET /api/v1/entries') {
      return send(res, 200, entriesOf(ledger));
    }
    if (route === 'POST /api/v1/entries') {
      const t = addEntry(market, ledger, JSON.parse(await bodyOf(req)) as Record<string, unknown>, `manual:${randomUUID()}`);
      void schedule();
      return send(res, 201, t);
    }
    if (route === 'POST /api/v1/balance') {
      const body = JSON.parse(await bodyOf(req)) as Record<string, unknown>;
      if (typeof body.asset === 'string' && priceOn(market, ledger, parseAssetId(body.asset), parseDay(String(body.day))) === null) {
        await fetchPrices(market, parseAssetId(body.asset), parseDay(String(body.day)));
      }
      const t = setBalance(market, ledger, body, `manual:${randomUUID()}`);
      void schedule();
      return send(res, 200, { entry: t });
    }
    if (route === 'GET /api/v1/price') {
      const asset = parseAssetId(url.searchParams.get('asset') ?? '');
      const day = parseDay(url.searchParams.get('day') ?? '');
      if (priceOn(market, ledger, asset, day) === null) {
        await fetchPrices(market, asset, day);
      }
      return send(res, 200, { price: priceOn(market, ledger, asset, day) });
    }
    if (route === 'DELETE /api/v1/price') {
      clearPrice(ledger, { asset: url.searchParams.get('asset'), day: url.searchParams.get('day') });
      return send(res, 200, {});
    }
    if (route === 'PUT /api/v1/price') {
      setPrice(ledger, JSON.parse(await bodyOf(req)) as Record<string, unknown>);
      return send(res, 200, {});
    }
    if (route === 'PUT /api/v1/ui') {
      setUi(ledger, JSON.parse(await bodyOf(req)) as Record<string, unknown>);
      return send(res, 200, {});
    }
    if (route === 'PUT /api/v1/targets') {
      setTargets(ledger, JSON.parse(await bodyOf(req)) as Record<string, unknown>);
      return send(res, 200, {});
    }
    if (route === 'PUT /api/v1/limits') {
      setLimits(ledger, JSON.parse(await bodyOf(req)) as Record<string, unknown>);
      return send(res, 200, {});
    }
    if (route === 'PUT /api/v1/order') {
      setOrder(ledger, JSON.parse(await bodyOf(req)));
      return send(res, 200, {});
    }
    if (req.method === 'PUT' && url.pathname.startsWith('/api/v1/entries/')) {
      const old = decodeURIComponent(url.pathname.slice('/api/v1/entries/'.length));
      const t = editEntry(market, ledger, old, JSON.parse(await bodyOf(req)) as Record<string, unknown>, `manual:${randomUUID()}`);
      void schedule();
      return send(res, 200, t);
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/api/v1/entries/')) {
      removeEntry(market, ledger, decodeURIComponent(url.pathname.slice('/api/v1/entries/'.length)));
      return send(res, 200, {});
    }
    if (url.pathname.startsWith('/api/')) {
      return send(res, 404, { error: 'Not found' });
    }
    serveWeb(url.pathname, res);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Request failed';
    // Rates for old entries arrive a moment after they are written; the client retries a 503.
    send(res, message.startsWith('No price on or before') ? 503 : 400, { error: message });
  }
  // There is no login yet, so a real portfolio stays on this machine.
})
  // Without this a second copy would lose the port but keep its scheduler running against the same databases.
  .on('error', (e) => {
    console.error(`Outpace could not start: ${e.message}`);
    process.exit(1);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Outpace on http://localhost:${PORT}`));
