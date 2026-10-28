import { createServer, type ServerResponse } from 'node:http';
import { report } from './app.ts';
import { openStore } from './db.ts';
import { parsePeriod } from './domain.ts';

const PORT = Number(process.env.PORT ?? 8790);
const store = openStore(process.env.OUTPACE_DB ?? 'data/outpace.db');

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/assets') {
      return send(res, 200, store.assets());
    }
    if (req.method === 'GET' && url.pathname === '/api/report') {
      let period;
      try {
        period = parsePeriod(url.searchParams.get('period') ?? 'all');
      } catch (e) {
        return send(res, 400, { error: (e as Error).message });
      }
      return send(res, 200, await report(store, period));
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : 'Report failed' });
  }
}).listen(PORT, () => console.log(`Outpace API on http://localhost:${PORT}`));
