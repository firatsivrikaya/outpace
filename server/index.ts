import { randomUUID, createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { addEntry, clearPrice, editEntry, entriesOf, heldOn, removeEntry, restoreEntry, sellableOn, setBalance, setLimits, setOrder, setPrice, setTargets, setUi } from './entries.ts';
import { priceOn } from './pricing.ts';
import { fetchPrices, scheduler, tick } from './schedule.ts';
import { searchAssets } from './search.ts';
import { view } from './view.ts';
import { backUp } from './backup.ts';
import { here, loginStart, setLoginStart } from './install.ts';
import { RESTART, running } from './running.ts';
import { checkKeys, keysState, loadKeys, parseKeys, removeKeys, saveKeys } from './keys.ts';
import { openLedger, openMarket } from './db.ts';
import { alpaca, catalog, quotes } from './feeds/alpaca.ts';
import { DEFAULT_PROFILE, parseAssetId, parseDay, todayIn, type AssetId, type Day } from './domain.ts';

// Keys such as Alpaca's live in .env.local, which never leaves the machine.
try {
  process.loadEnvFile('.env.local');
} catch {}

const PORT = Number(process.env.PORT ?? 8790);
// This computer only, because there is no login. A container sets it to all addresses, and what it publishes on the
// host decides who can reach it.
const HOST = process.env.OUTPACE_HOST ?? '127.0.0.1';
const DATA = process.env.OUTPACE_DATA ?? 'data';
const BACKUPS = process.env.OUTPACE_BACKUPS ?? `${resolve(DATA)}-backups`;
// Beside the server by default, so the app runs from any folder.
const WEB = process.env.OUTPACE_WEB ?? join(import.meta.dirname, '..', 'dist');
// Keys entered on the screen. They stay out of the databases, so a backup never holds them.
const KEYS = process.env.OUTPACE_KEYS ?? join(DATA, 'keys.txt');
const BODY_LIMIT = 10 * 1024 * 1024;
// A downloaded copy says which release and commit it is; one run from the code only knows its version.
const about = (file: string) => {
  const path = join(import.meta.dirname, '..', file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as { version?: string; commit?: string }) : {};
};
const VERSION = { version: about('release.json').version ?? about('package.json').version ?? null, commit: about('release.json').commit?.slice(0, 7) ?? null };
const market = openMarket(join(DATA, 'market.db'));
// Single user for now; a user's ledger is its own file.
const ledger = openLedger(join(DATA, 'users', 'default.db'));

loadKeys(KEYS);
const keysNow = () => keysState([alpaca, catalog, quotes].map((f) => market.source(f.id)));
// The sources that failed for want of keys are tried again now, not after their wait.
const keysChanged = () => {
  market.retrySources();
  void passes.now();
  return keysNow();
};

const passes = scheduler(async () => {
  await tick(market, [ledger]);
  backUp({ 'default.db': ledger, 'market.db': market }, BACKUPS, todayIn(Date.now()));
});
void passes.now();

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

async function objectBody(req: IncomingMessage) {
  const body: unknown = JSON.parse(await bodyOf(req));
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('Expected an object');
  }
  return body as Record<string, unknown>;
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

// Answers first, so the page knows it was heard.
function endWith(res: ServerResponse, code: number) {
  res.on('finish', () => process.exit(code));
  send(res, 200, {});
}

// The built web app. Any path that isn't a file is a page of the app.
function serveWeb(path: string, res: ServerResponse) {
  const wanted = resolve(WEB, `.${decodeURIComponent(path)}`);
  const file = wanted.startsWith(WEB + sep) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(WEB, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    res.end('The web app is not built. Run npm start.');
    return;
  }
  const decidesWhatRuns = file.endsWith('sw.js') || file.endsWith('index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...(decidesWhatRuns ? { 'Cache-Control': 'no-cache' } : {}) });
  createReadStream(file).pipe(res);
}

// With no login, what stops another site in the same browser is that it can't pose as this one. Tailscale serves
// the app under a *.ts.net name.
const HOSTS = /^(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.[\w-]+\.ts\.net)(:\d+)?$/;
const fromHere = ({ host, origin }: IncomingMessage['headers']) => HOSTS.test(host ?? '') && (origin === undefined || new URL(origin).host === host);

async function priceOrFetch(asset: AssetId, day: Day) {
  const known = priceOn(market, ledger, asset, day);
  if (known !== null) {
    return known;
  }
  await fetchPrices(market, asset, day);
  return priceOn(market, ledger, asset, day);
}

const SAVES: Record<string, { write(req: IncomingMessage, url: URL): unknown; pass?: true }> = {
  'PUT /api/v1/price': { write: async (req) => setPrice(ledger, await objectBody(req)), pass: true },
  'DELETE /api/v1/price': { write: (_req, url) => clearPrice(ledger, { asset: url.searchParams.get('asset'), day: url.searchParams.get('day') }), pass: true },
  'PUT /api/v1/ui': { write: async (req) => setUi(ledger, await objectBody(req)) },
  'PUT /api/v1/targets': { write: async (req) => setTargets(ledger, await objectBody(req)) },
  'PUT /api/v1/limits': { write: async (req) => setLimits(ledger, await objectBody(req)) },
  'PUT /api/v1/order': { write: async (req) => setOrder(ledger, JSON.parse(await bodyOf(req))) },
};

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
      if (!passes.warm()) {
        return send(res, 503, { error: 'Prices are still loading' }, { 'Retry-After': '5' });
      }
      // The view holds only absolute times, so the same ledger and prices give the same bytes.
      const body = JSON.stringify({ ...view(market, ledger, DEFAULT_PROFILE), keys: keysNow() });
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
      const t = addEntry(market, ledger, await objectBody(req), `manual:${randomUUID()}`);
      void passes.now();
      return send(res, 201, t);
    }
    if (route === 'POST /api/v1/balance') {
      const body = await objectBody(req);
      if (typeof body.asset === 'string') {
        await priceOrFetch(parseAssetId(body.asset), parseDay(String(body.day)));
      }
      const t = setBalance(market, ledger, body, `manual:${randomUUID()}`);
      void passes.now();
      return send(res, 200, { entry: t });
    }
    if (route === 'GET /api/v1/version') {
      return send(res, 200, VERSION);
    }
    if (route === 'GET /api/v1/running') {
      return send(res, 200, running(req.headers.host));
    }
    if (route === 'POST /api/v1/quit' || route === 'POST /api/v1/restart') {
      const { controls, update } = running(req.headers.host);
      const restart = route.endsWith('restart');
      if (!controls || (restart && update === null)) {
        throw new Error(controls ? 'There is no new version to start' : 'Outpace can only be stopped on the computer it runs on');
      }
      return endWith(res, restart ? RESTART : 0);
    }
    if (route === 'GET /api/v1/login-start') {
      return send(res, 200, loginStart(here()));
    }
    if (route === 'PUT /api/v1/login-start') {
      await setLoginStart(here(), await objectBody(req));
      return send(res, 200, loginStart(here()));
    }
    if (route === 'GET /api/v1/alpaca') {
      return send(res, 200, keysNow());
    }
    if (route === 'PUT /api/v1/alpaca') {
      const keys = parseKeys(await objectBody(req));
      await checkKeys(keys);
      saveKeys(KEYS, keys);
      return send(res, 200, keysChanged());
    }
    if (route === 'DELETE /api/v1/alpaca') {
      removeKeys(KEYS);
      return send(res, 200, keysChanged());
    }
    if (route === 'GET /api/v1/price') {
      const asset = parseAssetId(url.searchParams.get('asset') ?? '');
      const day = parseDay(url.searchParams.get('day') ?? '');
      return send(res, 200, { price: await priceOrFetch(asset, day) });
    }
    if (route === 'GET /api/v1/held') {
      const asset = parseAssetId(url.searchParams.get('asset') ?? '');
      const day = parseDay(url.searchParams.get('day') ?? '');
      return send(res, 200, { qty: heldOn(market, ledger.transactions(), asset, day) });
    }
    if (route === 'GET /api/v1/sellable') {
      const asset = parseAssetId(url.searchParams.get('asset') ?? '');
      const day = parseDay(url.searchParams.get('day') ?? '');
      return send(res, 200, { qty: sellableOn(market, ledger.transactions(), asset, day, url.searchParams.get('without')) });
    }
    const save = SAVES[route];
    if (save) {
      await save.write(req, url);
      if (save.pass) {
        void passes.now();
      }
      return send(res, 200, {});
    }
    if (req.method === 'PUT' && url.pathname.startsWith('/api/v1/entries/')) {
      const old = decodeURIComponent(url.pathname.slice('/api/v1/entries/'.length));
      const t = editEntry(market, ledger, old, await objectBody(req), `manual:${randomUUID()}`);
      void passes.now();
      return send(res, 200, t);
    }
    const restored = /^POST \/api\/v1\/entries\/([^/]+)\/restore$/.exec(route);
    if (restored) {
      restoreEntry(market, ledger, decodeURIComponent(restored[1]));
      void passes.now();
      return send(res, 200, {});
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/api/v1/entries/')) {
      removeEntry(market, ledger, decodeURIComponent(url.pathname.slice('/api/v1/entries/'.length)));
      void passes.now();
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
  .listen(PORT, HOST, () => {
    console.log(`Outpace on http://localhost:${PORT}`);
    // The downloaded app starts this as a child and waits to hear that it is serving.
    process.send?.('ready');
  });
