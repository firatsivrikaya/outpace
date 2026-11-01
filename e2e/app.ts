import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer, type AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
// A port nothing holds, so a run can never talk to a server it didn't start.
function freePort() {
  return new Promise<number>((done) => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
}

let built = '';
export const removeBuild = () => rmSync(built, { recursive: true, force: true });

const buildOnce = (() => {
  let dir = '';
  return () => {
    if (!dir) {
      dir = mkdtempSync(join(tmpdir(), 'outpace-web-'));
      execFileSync('npx', ['vite', 'build', '--outDir', join(dir, 'dist'), '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT,
        env: { ...process.env, NODE_ENV: 'production' },
      });
      built = dir;
    }
    return dir;
  };
})();

export interface App {
  url: string;
  post(path: string, body: unknown): Promise<Response>;
  entries(): Promise<{ kind: string; qty?: number; amount?: number; asset?: string | null; day: string }[]>;
  holding(id: string): Promise<{ qty: number; value: Record<string, number>; priceEdits?: { day: string; price: number }[] } | undefined>;
  stop(): void;
}

// A throwaway server on its own empty data folder, with made-up prices. Each test gets its own.
export async function startApp(): Promise<App> {
  const web = buildOnce();
  const data = mkdtempSync(join(tmpdir(), 'outpace-data-'));
  const port = await freePort();
  const server = spawn('node', ['--import', join(ROOT, 'e2e/fake-fetch.ts'), join(ROOT, 'server/index.ts')], {
    cwd: web,
    env: { ...process.env, PORT: String(port), OUTPACE_DATA: join(data, 'data'), OUTPACE_BACKUPS: join(data, 'backups') },
    stdio: 'ignore',
  });
  let exited = false;
  server.on('exit', () => {
    exited = true;
  });
  const url = `http://localhost:${port}`;
  const view = () => fetch(`${url}/api/v1/view`);
  for (let i = 0; ; i++) {
    const ok = await view().then((r) => r.ok, () => false);
    if (ok) {
      break;
    }
    if (exited || i > 100) {
      throw new Error('The test server did not start');
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    url,
    post: (path, body) => fetch(`${url}/api/v1${path}`, { method: 'POST', body: JSON.stringify(body) }),
    entries: async () => (await (await fetch(`${url}/api/v1/entries`)).json()) as never,
    holding: async (id) => ((await (await view()).json()) as { holdings: { id: string }[] }).holdings.find((h) => h.id === id) as never,
    stop() {
      server.kill();
      rmSync(data, { recursive: true, force: true });
    },
  };
}
