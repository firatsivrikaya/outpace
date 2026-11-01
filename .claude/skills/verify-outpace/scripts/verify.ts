#!/usr/bin/env node
// Drives Outpace like a user. See ../SKILL.md. Commands: list, doctor, run, up, sleep, wake, down.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright-core';
import { HOME, FORBIDDEN_PORTS, seedLedger, startGate, withCtx, type Run, type Screen } from './harness.ts';
import { JOURNEYS, LANGS, SCREEN_NAMES } from './journeys.ts';
import type { Lang } from '../../../../web/src/lib/i18n.ts';

const ROOT = resolve(import.meta.dirname, '../../../..');
const INSTANCE = join(HOME, 'instance.json');
const CHROMIUM = process.env.CHROMIUM ?? '/usr/bin/chromium';

interface Instance {
  pid: number;
  url: string;
  app: string;
  head: string;
  scratch: string;
}

const flag = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const listed = <T extends string>(name: string, all: T[]) => (flag(name)?.split(',') as T[] | undefined) ?? all;
const head = () => execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();

// Build output and server data go in a folder of this run's own, so cleanup can take all of it without guessing.
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'outpace-verify-'));
  process.env.TMPDIR = dir;
  return dir;
}

function readInstance() {
  if (!existsSync(INSTANCE)) {
    return null;
  }
  const saved = JSON.parse(readFileSync(INSTANCE, 'utf8')) as Instance;
  const line = existsSync(`/proc/${saved.pid}/cmdline`) ? readFileSync(`/proc/${saved.pid}/cmdline`, 'utf8') : '';
  return { saved, ours: line.includes('verify.ts') };
}

async function run() {
  const features = listed('only', Object.keys(JOURNEYS));
  const langs = listed<Lang>('lang', LANGS);
  const screens = listed<Screen>('screen', SCREEN_NAMES);
  const jobs = Number(flag('jobs') ?? 3);
  for (const f of features) {
    if (!JOURNEYS[f]) {
      throw new Error(`No feature called ${f}. Try: ${Object.keys(JOURNEYS).join(', ')}`);
    }
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = join(HOME, 'runs', stamp);
  mkdirSync(dir, { recursive: true });
  const scratchDir = scratch();
  const outcome: Run = { dir, results: [], log: (line) => console.log(line) };
  const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
  const queue = features.flatMap((name) => langs.flatMap((lang) => screens.map((screen) => ({ name, lang, screen }))));
  const total = queue.length;
  console.log(`Evidence: ${dir}\nBuild ${head()}. ${total} journeys, ${jobs} at a time.`);
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await withCtx(browser, outcome, job.name, job.lang, job.screen, JOURNEYS[job.name].seed, JOURNEYS[job.name].run);
    }
  };
  try {
    await Promise.all(Array.from({ length: jobs }, worker));
  } finally {
    await browser.close();
    rmSync(scratchDir, { recursive: true, force: true });
  }
  const failed = outcome.results.filter((r) => !r.ok);
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ build: head(), results: outcome.results }, null, 2));
  console.log(`\n${outcome.results.length - failed.length} passed, ${failed.length} failed. ${join(dir, 'results.json')}`);
  for (const f of failed) {
    console.log(`FAIL ${f.journey} ${f.step}: ${f.error}`);
  }
  process.exitCode = failed.length > 0 ? 1 : 0;
}

function doctor() {
  const lines: [boolean, string][] = [];
  const node = Number(process.versions.node.split('.')[0]);
  lines.push([node >= 24, `node ${process.versions.node}`]);
  lines.push([existsSync(CHROMIUM), `chromium ${CHROMIUM}`]);
  lines.push([existsSync(join(ROOT, 'node_modules/playwright-core')), 'node_modules (symlink it from the main checkout in a worktree)']);
  lines.push([existsSync(join(ROOT, 'e2e/app.ts')), 'e2e/app.ts']);
  lines.push([!process.env.PORT && !process.env.OUTPACE_DATA && !process.env.OUTPACE_API, 'no PORT, OUTPACE_DATA or OUTPACE_API in this shell']);
  const instance = readInstance();
  if (instance) {
    const port = Number(new URL(instance.saved.url).port);
    lines.push([instance.ours, `instance pid ${instance.saved.pid} is ours`]);
    lines.push([!FORBIDDEN_PORTS.includes(port), `instance port ${port} is not reserved`]);
    lines.push([instance.saved.scratch.startsWith(tmpdir()) || instance.saved.scratch.startsWith('/tmp'), `instance data under ${instance.saved.scratch}`]);
    lines.push([instance.saved.head === head(), `instance build ${instance.saved.head}, checkout ${head()}`]);
    console.log(`instance ${instance.saved.url}`);
  } else {
    console.log('no instance up, which is fine for `run`');
  }
  for (const [ok, text] of lines) {
    console.log(`${ok ? 'ok  ' : 'BAD '} ${text}`);
  }
  process.exitCode = lines.every(([ok]) => ok) ? 0 : 1;
}

// A seeded instance to drive by hand. It stays until `down`.
async function up() {
  if (readInstance()?.ours) {
    throw new Error('An instance is already up. Run `down` first.');
  }
  const dir = scratch();
  const { startApp } = await import('../../../../e2e/app.ts');
  const app = await startApp();
  const gate = await startGate(Number(new URL(app.url).port));
  await seedLedger(app);
  mkdirSync(HOME, { recursive: true });
  const saved: Instance = { pid: process.pid, url: gate.url, app: app.url, head: head(), scratch: dir };
  writeFileSync(INSTANCE, JSON.stringify(saved, null, 2));
  process.on('SIGUSR1', () => gate.sleep());
  process.on('SIGUSR2', () => void gate.wake());
  const stop = () => {
    app.stop();
    void gate.close().finally(() => {
      rmSync(dir, { recursive: true, force: true });
      rmSync(INSTANCE, { force: true });
      process.exit(0);
    });
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  console.log(`READY ${gate.url}`);
}

function signal(name: NodeJS.Signals) {
  const instance = readInstance();
  if (!instance?.ours) {
    throw new Error('No instance of ours is up.');
  }
  process.kill(instance.saved.pid, name);
}

const commands: Record<string, () => unknown> = {
  list: () => console.log(Object.keys(JOURNEYS).join('\n')),
  doctor,
  run,
  up,
  sleep: () => signal('SIGUSR1'),
  wake: () => signal('SIGUSR2'),
  down() {
    if (readInstance()?.ours) {
      signal('SIGTERM');
    } else {
      rmSync(INSTANCE, { force: true });
    }
  },
};

const command = commands[process.argv[2] ?? ''];
if (!command) {
  console.error(`Use one of: ${Object.keys(commands).join(', ')}`);
  process.exit(2);
}
await command();
