import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { newer, pack } from '../server/updates.ts';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'release');
const cache = join(homedir(), '.cache', 'outpace-release');
const keyFile = join(homedir(), '.config', 'outpace', 'release-key.pem');
const bump = process.argv[2];
const node = process.versions.node;
const major = Number(node.split('.')[0]);

const TARGETS = [
  { name: 'windows', node: 'win-x64', archive: 'zip', binary: 'node.exe', launcher: 'outpace.cmd' },
  { name: 'mac-apple-silicon', node: 'darwin-arm64', archive: 'tar.xz', binary: 'bin/node', launcher: 'outpace.command' },
  { name: 'mac-intel', node: 'darwin-x64', archive: 'tar.xz', binary: 'bin/node', launcher: 'outpace.command' },
  { name: 'linux', node: 'linux-x64', archive: 'tar.xz', binary: 'bin/node', launcher: 'outpace.sh' },
];

interface Latest {
  version: string;
  node: number;
  key?: string;
}

const run = (command: string, args: string[], cwd = root) =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

const fail = (message: string): never => {
  throw new Error(message);
};

const fingerprint = (key: KeyObject) =>
  createHash('sha256').update(createPublicKey(key).export({ type: 'spki', format: 'der' })).digest('hex').slice(0, 16);

function signingKey(published: Latest | null) {
  if (!existsSync(keyFile)) {
    if (published) {
      fail(`${keyFile} is missing. Restore it from your backup: installed copies only accept updates signed with it.`);
    }
    mkdirSync(join(keyFile, '..'), { recursive: true });
    const { privateKey } = generateKeyPairSync('ed25519');
    writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    console.log(`Created the update signing key at ${keyFile}. Back it up: without it, installed copies can't update.`);
  }
  const key = createPrivateKey(readFileSync(keyFile));
  if (published?.key && published.key !== fingerprint(key)) {
    fail(`${keyFile} is not the key the published releases were signed with; installed copies would refuse this one.`);
  }
  return key;
}

async function publishedLatest(repo: string): Promise<Latest | null> {
  const res = await fetch(`https://github.com/${repo}/releases/latest/download/latest.json`);
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    fail(`GitHub answered ${res.status} for the latest release of ${repo}`);
  }
  return (await res.json()) as Latest;
}

function bumped(version: string, part: string) {
  const [x, y, z] = version.split('.').map(Number);
  return part === 'major' ? `${x + 1}.0.0` : part === 'minor' ? `${x}.${y + 1}.0` : `${x}.${y}.${z + 1}`;
}

function setVersion(version: string) {
  for (const file of ['package.json', 'package-lock.json']) {
    const path = join(root, file);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    json.version = version;
    if (json.packages?.['']) {
      json.packages[''].version = version;
    }
    writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
  }
}

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

async function runtime(target: (typeof TARGETS)[number]) {
  const file = `node-v${node}-${target.node}.${target.archive}`;
  const path = join(cache, file);
  if (!existsSync(path)) {
    mkdirSync(cache, { recursive: true });
    const res = await fetch(`https://nodejs.org/dist/v${node}/${file}`);
    if (!res.ok) {
      fail(`nodejs.org answered ${res.status} for ${file}`);
    }
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const sums = await (await fetch(`https://nodejs.org/dist/v${node}/SHASUMS256.txt`)).text();
  const expected = sums.split('\n').find((line) => line.endsWith(`  ${file}`))?.split(' ')[0];
  if (!expected || createHash('sha256').update(readFileSync(path)).digest('hex') !== expected) {
    rmSync(path);
    fail(`${file} does not match nodejs.org's checksum`);
  }
  return path;
}

async function buildDownloads(version: string, commit: string, repo: string, key: KeyObject) {
  run('npm', ['run', 'build']);
  rmSync(out, { recursive: true, force: true });
  const app = join(out, 'app');
  // The server runs from its TypeScript on plain Node and imports no packages, so its source is the app.
  for (const dir of ['server', 'shared']) {
    cpSync(join(root, dir), join(app, dir), { recursive: true, filter: (path) => !path.endsWith('.test.ts') });
  }
  rmSync(join(app, 'server', 'dev.ts'), { force: true });
  cpSync(join(root, 'dist'), join(app, 'dist'), { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'outpace', version, type: 'module' }, null, 2));
  const publicKey = createPublicKey(key).export({ type: 'spki', format: 'pem' }).toString();
  const updates = `https://github.com/${repo}/releases`;
  writeFileSync(join(app, 'release.json'), JSON.stringify({ version, commit, updates, publicKey, node: major }, null, 2));

  const files = Object.fromEntries(filesIn(app).map((path) => [relative(app, path).split('\\').join('/'), readFileSync(path)]));
  const { bundle, signature } = pack(files, key);
  const bundleName = `outpace-app-${version}.bin`;
  writeFileSync(join(out, bundleName), bundle);
  const latest = { version, commit, node: major, app: bundleName, signature, key: fingerprint(key) };
  writeFileSync(join(out, 'latest.json'), JSON.stringify(latest, null, 2));

  const assets = [join(out, bundleName), join(out, 'latest.json')];
  for (const target of TARGETS) {
    const stage = join(out, 'stage', target.name);
    const dir = join(stage, 'outpace');
    mkdirSync(join(dir, 'runtime'), { recursive: true });
    const archive = await runtime(target);
    const inside = `node-v${node}-${target.node}/${target.binary}`;
    if (target.archive === 'zip') {
      run('unzip', ['-q', '-j', archive, inside, '-d', join(dir, 'runtime')]);
    } else {
      run('tar', ['-xJf', archive, '-C', join(dir, 'runtime'), '--strip-components=2', inside]);
    }
    cpSync(app, join(dir, 'app'), { recursive: true });
    cpSync(join(root, 'scripts', 'desktop', 'start.mjs'), join(dir, 'start.mjs'));
    cpSync(join(root, 'scripts', 'desktop', target.launcher), join(dir, target.launcher));
    chmodSync(join(dir, target.launcher), 0o755);
    const zip = join(out, `outpace-${target.name}.zip`);
    run('zip', ['-q', '-r', '-X', zip, 'outpace'], stage);
    assets.push(zip);
    console.log(`${relative(root, zip)}: ${(statSync(zip).size / 1e6).toFixed(0)} MB`);
  }
  rmSync(join(out, 'stage'), { recursive: true, force: true });
  await checkDownload();
  return assets;
}

// Runs the download for this computer the way a user would, in a throwaway home, so a release that can't start,
// add itself to the menu, start at login or update never gets published. The other systems' downloads are not run.
async function checkDownload() {
  const target = TARGETS.find((t) => t.node === `${process.platform}-${process.arch}`);
  if (!target || target.archive === 'zip') {
    console.log('The downloads were not run: this computer is not one they are for.');
    return;
  }
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
  const dir = mkdtempSync(join(tmpdir(), 'outpace-check-'));
  try {
    run('unzip', ['-q', join(out, `outpace-${target.name}.zip`), '-d', dir]);
    const { XDG_DATA_HOME: _data, XDG_CONFIG_HOME: _config, OUTPACE_HOME: _home, ...env } = process.env;
    for (const check of ['check.mjs', 'check-update.mjs']) {
      execFileSync(join(dir, 'outpace', 'runtime', 'node'), [join(root, 'scripts', 'desktop', check), join(dir, 'outpace')], {
        env: { ...env, HOME: join(dir, 'home'), PORT: String(port), OUTPACE_OPEN: 'none' },
        stdio: 'inherit',
      });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const attempt = (command: string, args: string[]) => {
  try {
    return execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};

function publish(repo: string, version: string, commit: string, assets: string[]) {
  const tag = `v${version}`;
  const draft = attempt('gh', ['release', 'view', tag, '-R', repo, '--json', 'isDraft', '-q', '.isDraft']);
  if (draft === 'false') {
    fail(`Outpace ${version} is already published.`);
  }
  if (draft === 'true') {
    run('gh', ['release', 'delete', tag, '-R', repo, '--yes']);
  }
  const notes = `${readFileSync(join(root, 'scripts', 'desktop', 'INSTALL.md'), 'utf8')}\nBuilt from commit ${commit}.\n`;
  try {
    run('gh', ['release', 'create', tag, '-R', repo, '--draft', '--title', `Outpace ${version}`, '--notes', notes, ...assets]);
    run('gh', ['release', 'edit', tag, '-R', repo, '--draft=false', '--latest']);
  } catch {
    attempt('gh', ['release', 'delete', tag, '-R', repo, '--yes']);
    fail(`Publishing Outpace ${version} failed and was undone; \`npm run release publish\` tries again.`);
  }
  console.log(`Published Outpace ${version} (${commit.slice(0, 7)}): https://github.com/${repo}/releases/latest`);
}

function checkPublishable(version: string, published: Latest | null) {
  if (published && !newer(version, published.version)) {
    fail(`${version} is not newer than the published ${published.version}; set package.json's version past it.`);
  }
  if (published && major > published.node) {
    fail(`This Node (${major}) is newer than the published release's (${published.node}): installed copies couldn't update. Release with Node ${published.node}.`);
  }
}

async function main() {
  if (bump && !['patch', 'minor', 'major', 'publish'].includes(bump)) {
    fail('Usage: npm run release [patch|minor|major|publish]');
  }
  const current = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;
  const repo = process.env.OUTPACE_RELEASES || run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']);
  const published = await publishedLatest(repo);
  const key = signingKey(published);

  if (!bump) {
    const commit = run('git', ['rev-parse', 'HEAD']) + (run('git', ['status', '--porcelain']) ? '-dirty' : '');
    await buildDownloads(current, commit, repo, key);
    console.log(`Built Outpace ${current} in release/ to try. \`npm run release patch\` publishes the next version.`);
    return;
  }

  if (run('git', ['branch', '--show-current']) !== 'master') {
    fail('Release from master.');
  }
  if (run('git', ['status', '--porcelain'])) {
    fail('Commit or stash your changes first: a release is built from a commit.');
  }
  run('git', ['fetch', '-q', 'origin', 'master', '--tags']);
  if (run('git', ['rev-parse', 'HEAD']) !== run('git', ['rev-parse', 'origin/master'])) {
    fail('master and origin/master differ: push or pull first.');
  }
  if (bump === 'publish') {
    if (attempt('git', ['describe', '--exact-match', '--tags', 'HEAD']) !== `v${current}`) {
      fail(`This commit is not tagged v${current}; \`npm run release patch\` makes a new release.`);
    }
    checkPublishable(current, published);
    const commit = run('git', ['rev-parse', 'HEAD']);
    publish(repo, current, commit, await buildDownloads(current, commit, repo, key));
    return;
  }

  const version = bumped(current, bump);
  checkPublishable(version, published);
  if (run('git', ['tag', '-l', `v${version}`])) {
    fail(`The tag v${version} already exists.`);
  }
  setVersion(version);
  run('git', ['commit', '-q', '-am', `Release ${version}`]);
  run('git', ['tag', '-a', `v${version}`, '-m', `Outpace ${version}`]);
  const undo = (why: string) => {
    run('git', ['tag', '-d', `v${version}`]);
    run('git', ['reset', '-q', '--hard', 'HEAD~1']);
    return fail(`${why}, so the version bump was undone.`);
  };
  const commit = run('git', ['rev-parse', 'HEAD']);
  const assets = await buildDownloads(version, commit, repo, key).catch((err: Error) => undo(`The build failed (${err.message})`));
  try {
    execFileSync('git', ['push', '--atomic', 'origin', 'master', `v${version}`], { cwd: root, stdio: 'inherit' });
  } catch {
    undo('The push failed');
  }
  publish(repo, version, commit, assets);
}


await main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
