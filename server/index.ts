import { createHash } from 'node:crypto';
import { createServer, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { tick, view } from './app.ts';
import { openLedger, openMarket } from './db.ts';
import { DEFAULT_PROFILE } from './domain.ts';

// Keys such as Alpaca's live in .env.local, which never leaves the machine.
try {
  process.loadEnvFile('.env.local');
} catch {}

const PORT = Number(process.env.PORT ?? 8790);
const DATA = process.env.OUTPACE_DATA ?? 'data';
const EVERY = 60_000;
const market = openMarket(join(DATA, 'market.db'));
// Single user for now; a user's ledger is its own file.
const ledger = openLedger(join(DATA, 'users', 'default.db'));

// The next pass starts a minute after the last one ends, so a slow source never overlaps itself.
let warm = false;
async function schedule() {
  try {
    await tick(market, [ledger]);
  } catch (e) {
    console.error('Scheduler pass failed', e);
  }
  warm = true;
  setTimeout(schedule, EVERY);
}
void schedule();

const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/v1/assets') {
      return send(res, 200, market.assets());
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/view') {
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
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : 'View failed' });
  }
// There is no login yet, so a real portfolio stays on this machine.
}).listen(PORT, '127.0.0.1', () => console.log(`Outpace API on http://localhost:${PORT}`));
