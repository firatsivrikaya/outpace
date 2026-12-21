import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { tabLaunch, windowLaunch } from './appWindow.ts';
import { here, install } from './install.ts';
import { RESTART } from './running.ts';
import { newer, unpack } from './updates.ts';

// What a downloaded copy runs. It serves the app from the user's own data folder, opens it in a window, starts the
// server again if it stops, and fetches signed updates in the background.

interface Release {
  version: string;
  commit: string;
  updates: string;
  publicKey: string;
  node: number;
}

interface Latest {
  version: string;
  node: number;
  app: string;
  signature: string;
}

const CHECK_EVERY = 6 * 3_600_000;
// How long opening waits for a new version before it starts the one it has.
const WAIT_AT_START = 8000;
const VERSION = /^\d+\.\d+\.\d+$/;
const app = join(import.meta.dirname, '..');
const release = JSON.parse(await readFile(join(app, 'release.json'), 'utf8')) as Release;
const home = process.env.OUTPACE_HOME ?? process.cwd();
const versions = join(home, 'versions');
const url = `http://127.0.0.1:${Number(process.env.PORT) || 8790}`;
// The unzipped download this runs from, found from its own Node, which is the one thing every version shares.
const unzipped = join(dirname(process.execPath), '..');
if (existsSync(join(unzipped, 'start.mjs'))) {
  process.env.OUTPACE_INSTALL ??= unzipped;
}
const IN_MENU: Record<string, string> = {
  win32: 'Outpace is now in your Start menu and on your desktop.',
  darwin: 'Outpace is now in your Applications folder, so Spotlight and Launchpad find it.',
  linux: 'Outpace is now in your app menu.',
};

function addToMenu() {
  const s = here();
  if (!s) {
    return;
  }
  install(s, home)
    .then((added) => {
      if (added) {
        console.log(IN_MENU[process.platform]);
      }
    })
    .catch((err: Error) => console.log(`Could not add Outpace to your menu: ${err.message}`));
}

function openBrowser() {
  if (process.env.OUTPACE_OPEN === 'none') {
    return;
  }
  const [command, args] = windowLaunch(process.platform, process.env, existsSync, url);
  const fallback = () => {
    const [tab, tabArgs] = tabLaunch(process.platform, url);
    spawn(tab, tabArgs, { stdio: 'ignore', detached: true })
      .on('error', () => console.log(`Open ${url} in your browser.`))
      .unref();
  };
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', fallback).unref();
}

async function running() {
  const res = await fetch(`${url}/api/v1/assets?q=`, { signal: AbortSignal.timeout(1000) }).catch(() => null);
  return res?.ok === true;
}

async function download(path: string) {
  const res = await fetch(`${release.updates}/${path}`, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) {
    throw new Error(`GitHub answered ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

// Fetches a newer version if there is one, and says where it put it.
async function update() {
  const latest = JSON.parse((await download('latest/download/latest.json')).toString('utf8')) as Latest;
  if (!VERSION.test(latest.version)) {
    throw new Error(`The release says its version is ${latest.version}`);
  }
  const target = join(versions, latest.version);
  if (!newer(latest.version, release.version) || existsSync(target)) {
    return null;
  }
  if (latest.node > Number(process.versions.node.split('.')[0])) {
    console.log(`Outpace ${latest.version} is out. Download it again from ${release.updates}/latest`);
    return null;
  }
  const files = unpack(await download(`download/v${latest.version}/${latest.app}`), latest.signature, release.publicKey);
  if ((JSON.parse(files['release.json']?.toString('utf8') ?? '{}') as Partial<Release>).version !== latest.version) {
    throw new Error('The update is not the version it says');
  }
  const partial = `${target}.partial`;
  await rm(partial, { recursive: true, force: true });
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(partial, path)), { recursive: true });
    await writeFile(join(partial, path), data);
  }
  await rename(partial, target);
  return target;
}

async function prune() {
  const names = existsSync(versions) ? await readdir(versions) : [];
  const older = names.filter((name) => VERSION.test(name) && newer(release.version, name)).sort((a, b) => (newer(a, b) ? -1 : 1));
  for (const name of names) {
    const dir = join(versions, name);
    if (dir !== app && name !== older[0]) {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

// The folder of a version that was fetched and hasn't been started.
let fetched: string | null = null;
let server: ChildProcess | null = null;
const tellServer = () => server?.connected && server.send({ update: fetched && basename(fetched) });

let checking: Promise<void> | null = null;
// One at a time, because two would write the same files. A slow one from the start is still the one asked about later.
function checkForUpdates() {
  checking ??= update()
    .then((dir) => {
      if (dir) {
        fetched = dir;
        tellServer();
        if (up) {
          console.log('A new Outpace is ready: choose Restart to update on its page, or close this window and open Outpace again.');
        }
      }
    })
    .catch((err: Error) => console.log(`Could not check for a new Outpace: ${err.message}`))
    .finally(() => {
      checking = null;
    });
  return checking;
}

let watching: ReturnType<typeof setInterval> | undefined;
function watchForUpdates() {
  watching = setInterval(checkForUpdates, CHECK_EVERY).unref();
}

function serve() {
  return new Promise<{ ready: boolean; code: number }>((resolve) => {
    let ready = false;
    const child = spawn(process.execPath, [process.argv[1]], {
      env: { ...process.env, OUTPACE_SERVER: '1' },
      stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    });
    serving = true;
    server = child;
    const forward = () => child.kill('SIGTERM');
    process.on('SIGTERM', forward);
    child.on('message', (message) => {
      ready ||= message === 'ready';
      if (ready) {
        tellServer();
        started();
      }
    });
    child.on('exit', (code) => {
      serving = false;
      server = null;
      process.off('SIGTERM', forward);
      resolve({ ready, code: code ?? 1 });
    });
  });
}

// Runs a version that was fetched, in place of this one. A page that asked for it is open already, so then it opens
// no window.
function hand(dir: string) {
  return new Promise<{ ready: boolean; code: number }>((resolve) => {
    let ready = false;
    const child = spawn(process.execPath, [join(dir, 'server', 'desktop.ts')], { env: { ...process.env, ...(up ? { OUTPACE_OPEN: 'none' } : {}) }, stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
    serving = true;
    const forward = () => child.kill('SIGTERM');
    process.on('SIGTERM', forward);
    const over = (code: number) => {
      serving = false;
      process.off('SIGTERM', forward);
      resolve({ ready, code });
    };
    child.on('message', (message) => {
      if (message === 'ready' && !ready) {
        ready = true;
        process.send?.('ready');
      }
    });
    child.on('error', () => over(1));
    child.on('exit', (code) => over(code ?? 1));
  });
}

let serving = false;
let up = false;
function started() {
  if (up) {
    return;
  }
  up = true;
  process.send?.('ready');
  console.log(`\nOutpace ${release.version} (${release.commit.slice(0, 7)}) is running at ${url}`);
  console.log(`Your data is in ${home}`);
  console.log('Keep this window open while you use Outpace; closing it stops Outpace.\n');
  openBrowser();
  addToMenu();
  prune()
    .catch((err: Error) => console.log(`Could not remove old versions: ${err.message}`))
    .finally(() => setTimeout(checkForUpdates, 10_000));
  watchForUpdates();
}

if (process.env.OUTPACE_SERVER === '1') {
  // Beside the data folder, where the first release kept them.
  process.env.OUTPACE_KEYS ??= join(home, 'keys.txt');
  // Asked to stop is a clean stop, so the starter doesn't start the server again.
  for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM'] as const) {
    process.on(signal, () => process.exit(0));
  }
  process.on('disconnect', () => process.exit(0));
  await import('./index.ts');
} else {
  if (await running()) {
    console.log(`Outpace is already running at ${url}.`);
    openBrowser();
    process.exit(0);
  }
  // The terminal sends these to the server too, which stops; this process waits for it.
  const quit = () => {
    if (!serving) {
      process.exit(0);
    }
  };
  process.on('SIGINT', quit);
  process.on('SIGHUP', quit);
  process.on('SIGTERM', quit);
  // Opening Outpace is also how to update it: a copy that is behind starts the new version now, not next time.
  const slow = new Promise<null>((resolve) => setTimeout(resolve, WAIT_AT_START, null).unref());
  await Promise.race([checkForUpdates(), slow]);
  let startFetched = fetched !== null;
  let delay = 500;
  for (;;) {
    if (startFetched && fetched) {
      // The new version looks for the one after it.
      clearInterval(watching);
      const { ready, code } = await hand(fetched);
      if (ready || code === 0) {
        process.exit(code);
      }
      console.log(`The new Outpace stopped before it started; staying on ${release.version}.`);
      startFetched = false;
      fetched = null;
      if (up) {
        watchForUpdates();
      }
    }
    const since = Date.now();
    const { ready, code } = await serve();
    if (code === RESTART) {
      startFetched = true;
      continue;
    }
    if (code === 0 || !up || !ready) {
      process.exit(code);
    }
    delay = Date.now() - since > 60_000 ? 1000 : Math.min(delay * 2, 30_000);
    console.log(`Outpace stopped unexpectedly; starting it again in ${delay / 1000} s.`);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
