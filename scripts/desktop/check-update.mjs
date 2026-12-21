import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pack } from '../../server/updates.ts';

// Proves an unzipped download can be updated and stopped from its own page: `runtime/node check-update.mjs <the
// outpace folder>`. It works on a copy, with made-up later versions served from this computer.

const work = mkdtempSync(join(tmpdir(), 'outpace-update-'));
const dir = join(work, 'outpace');
const port = Number(process.env.PORT);
const url = `http://127.0.0.1:${port}`;
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
let output = '';
let published = null;
let slow = 0;

const fail = (message) => {
  throw new Error(message);
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const api = async (path, method = 'GET', headers = {}) => {
  const res = await fetch(`${url}/api/v1/${path}`, { method, headers, signal: AbortSignal.timeout(5000) });
  return { status: res.status, json: await res.json() };
};
const read = (path) => api(path).then((res) => res.json, () => null);

async function until(what, check, seconds = 60) {
  for (let waited = 0; waited < seconds * 4; waited++) {
    if (await check()) {
      console.log(`ok  ${what}`);
      return;
    }
    await sleep(250);
  }
  fail(`Waited ${seconds} s and it never happened: ${what}`);
}

const filesIn = (from) =>
  readdirSync(from).flatMap((name) => {
    const path = join(from, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });

// This download's own files under a later version number.
function publish(version, change = {}) {
  const app = join(dir, 'app');
  const files = Object.fromEntries(filesIn(app).map((path) => [relative(app, path).split('\\').join('/'), readFileSync(path)]));
  files['release.json'] = Buffer.from(JSON.stringify({ ...JSON.parse(files['release.json']), version }));
  const { bundle, signature } = pack({ ...files, ...change }, privateKey);
  published = { latest: { version, node: Number(process.versions.node.split('.')[0]), app: 'app.bin', signature }, bundle };
}

const releases = createServer(async (req, res) => {
  if (!published) {
    res.writeHead(404).end();
  } else {
    if (req.url.endsWith('latest.json')) {
      res.end(JSON.stringify(published.latest));
    } else {
      await sleep(slow);
      res.end(published.bundle);
    }
  }
});

function start(home) {
  const child = spawn(join(dir, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node'), [join(dir, 'start.mjs')], {
    env: { ...process.env, OUTPACE_HOME: join(work, home), OUTPACE_INSTALL: '', OUTPACE_OPEN: 'none' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (data) => (output += data));
  child.stderr.on('data', (data) => (output += data));
  const exited = new Promise((done) => child.on('exit', done));
  return { child, exited };
}

async function quit({ exited }) {
  if ((await api('quit', 'POST')).status !== 200) {
    fail('Quit was refused');
  }
  const code = await Promise.race([exited, sleep(15_000).then(() => 'still running')]);
  if (code !== 0 || (await read('version'))) {
    fail(`After Quit the starter says ${code}`);
  }
  console.log('ok  Quit stops it, and nothing starts it again');
}

let running = null;
try {
  cpSync(resolve(process.argv[2] ?? ''), dir, { recursive: true });
  await new Promise((done) => releases.listen(0, '127.0.0.1', done));
  const about = join(dir, 'app', 'release.json');
  const release = JSON.parse(readFileSync(about, 'utf8'));
  writeFileSync(about, JSON.stringify({ ...release, updates: `http://127.0.0.1:${releases.address().port}`, publicKey: publicKey.export({ type: 'spki', format: 'pem' }) }));
  const on = async (version) => (await read('version'))?.version === version;

  running = start('updates');
  await until(`it starts on ${release.version}`, () => on(release.version));
  if ((await api('restart', 'POST')).status !== 400) {
    fail('It restarted with no new version');
  }
  publish('99.0.0');
  await until('it fetches a new version and offers it', async () => (await read('running'))?.update === '99.0.0');
  const restarted = await api('restart', 'POST');
  if (restarted.status !== 200) {
    fail(`Restart answered ${restarted.status}`);
  }
  await until('Restart starts the new version', () => on('99.0.0'));
  publish('99.0.1');
  await until('the new version finds the one after it', async () => (await read('running'))?.update === '99.0.1');
  await api('restart', 'POST');
  await until('and restarts into that one too', () => on('99.0.1'));
  await quit(running);

  published = null;
  running = start('broken');
  await until('a fresh copy starts', () => on(release.version));
  publish('99.0.2', { 'server/index.ts': Buffer.from('throw new Error("made to fail")') });
  await until('it offers a version that can not start', async () => (await read('running'))?.update === '99.0.2');
  await api('restart', 'POST');
  await until('the version before it comes back', async () => output.includes('stopped before it started') && (await on(release.version)));
  if ((await read('running'))?.update !== null) {
    fail('It still offers the version that could not start');
  }
  await quit(running);

  // Longer than opening Outpace waits for a new version.
  slow = 12_000;
  publish('99.0.3');
  running = start('slow');
  await until('a slow download does not hold up the start', () => on(release.version), 11);
  await until('and is offered once it is in', async () => (await read('running'))?.update === '99.0.3');
  await quit(running);
  running = null;
  console.log('Updating and quitting work.');
} catch (err) {
  console.error(`\nFAILED: ${err.message}\n\nWhat Outpace printed:\n${output}`);
  process.exitCode = 1;
} finally {
  running?.child.kill('SIGTERM');
  await Promise.race([running?.exited, sleep(5000)]);
  releases.close();
  rmSync(work, { recursive: true, force: true });
}
process.exit();
