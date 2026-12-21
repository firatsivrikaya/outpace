import { execFileSync, spawn } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

// Proves an unzipped download works on the system it runs on: `runtime/node check.mjs <the outpace folder>`.
// It starts Outpace the way a first double-click does, opens it from the menu entry it made, and starts it the
// way the next login would. It writes to the user's folders, so `npm run release` gives it a throwaway home.

const dir = resolve(process.argv[2] ?? '');
const url = `http://127.0.0.1:${Number(process.env.PORT) || 8790}`;
const win = process.platform === 'win32';
const mac = process.platform === 'darwin';
const node = join(dir, 'runtime', win ? 'node.exe' : 'node');
const user = homedir();
const home = win
  ? join(process.env.LOCALAPPDATA, 'outpace')
  : mac
    ? join(user, 'Library', 'Application Support', 'outpace')
    : join(process.env.XDG_DATA_HOME || join(user, '.local', 'share'), 'outpace');
let output = '';

const fail = (message) => {
  throw new Error(message);
};
const ok = (message) => console.log(`ok  ${message}`);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const powershell = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim();

async function api(path, method = 'GET', body) {
  const res = await fetch(`${url}/api/v1/${path}`, { method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000) });
  return { status: res.status, json: await res.json() };
}

const up = () =>
  api('version').then(
    (res) => res.status === 200,
    () => false,
  );

async function until(what, check, seconds = 120) {
  for (let waited = 0; waited < seconds * 2; waited++) {
    if (await check()) {
      return ok(what);
    }
    await sleep(500);
  }
  fail(`Waited ${seconds} s and it never happened: ${what}`);
}

// The starters of this copy, and no other Outpace on the machine. A launcher starts it by a relative path from
// its own folder, and a login entry by its full path.
function ours() {
  const read = (command, args) => {
    try {
      return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  };
  const folder = realpathSync(dir);
  const cwd = (pid) => (mac ? read('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn']).split('\n').find((line) => line.startsWith('n'))?.slice(1) : read('readlink', [`/proc/${pid}/cwd`]));
  return read('pgrep', ['-f', 'start\\.mjs'])
    .split('\n')
    .filter((pid) => pid && (read('ps', ['-o', 'command=', '-p', pid]).includes(dir) || cwd(pid) === folder))
    .map(Number);
}

async function stop() {
  if (win) {
    // Stopping one of the three would have the next one up start it again, so all three go.
    powershell(
      "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'start\\.mjs|desktop\\.ts' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
    );
  } else {
    for (const pid of ours()) {
      process.kill(pid, 'SIGTERM');
    }
  }
  await until('it stops', async () => !(await up()), 30);
}

// What a shell would run for a menu entry's Exec line.
const execOf = (entry) => readFileSync(entry, 'utf8').match(/^Exec=(.*)$/m)[1].replace(/%%/g, '%');
const detached = (command, args) => spawn(command, args, { detached: true, stdio: 'ignore' }).unref();

const places = win
  ? (() => {
      const programs = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
      return { menu: join(programs, 'Outpace.lnk'), desktop: join(powershell("[Environment]::GetFolderPath('Desktop')"), 'Outpace.lnk'), login: join(programs, 'Startup', 'Outpace.lnk') };
    })()
  : mac
    ? { menu: join(user, 'Applications', 'Outpace.app'), login: join(user, 'Library', 'LaunchAgents', 'com.outpace.app.plist') }
    : {
        menu: join(process.env.XDG_DATA_HOME || join(user, '.local', 'share'), 'applications', 'outpace.desktop'),
        login: join(process.env.XDG_CONFIG_HOME || join(user, '.config'), 'autostart', 'outpace.desktop'),
      };

function shortcut(path, target) {
  const [to, style] = powershell(`$l = (New-Object -ComObject WScript.Shell).CreateShortcut('${path}'); "$($l.TargetPath)|$($l.WindowStyle)"`).split('|');
  if (to.toLowerCase() !== target.toLowerCase() || style !== '7') {
    fail(`${path} opens ${to} in window style ${style}, not ${target} minimised`);
  }
}

function menuEntryIsRight() {
  if (win) {
    shortcut(places.menu, join(dir, 'outpace.cmd'));
    shortcut(places.desktop, join(dir, 'outpace.cmd'));
    if (!existsSync(join(home, 'outpace.ico'))) {
      fail('The shortcut has no icon file');
    }
  } else if (mac) {
    execFileSync('plutil', ['-lint', join(places.menu, 'Contents', 'Info.plist')]);
    accessSync(join(places.menu, 'Contents', 'MacOS', 'Outpace'), constants.X_OK);
  } else if (!execOf(places.menu).includes(join(dir, 'outpace.sh'))) {
    fail(`The menu entry runs ${execOf(places.menu)}`);
  }
  ok('the menu entry points at this copy');
}

function openFromMenu() {
  if (win) {
    detached('cmd.exe', ['/c', 'start', '', places.menu]);
  } else if (mac) {
    execFileSync('open', [places.menu]);
  } else {
    detached('sh', ['-c', execOf(places.menu)]);
  }
}

function logIn() {
  if (win) {
    detached('cmd.exe', ['/c', 'start', '', places.login]);
  } else if (mac) {
    execFileSync('plutil', ['-lint', places.login]);
    execFileSync('launchctl', ['bootstrap', `gui/${process.getuid()}`, places.login]);
  } else {
    detached('sh', ['-c', execOf(places.login)]);
  }
}

async function main() {
  const release = JSON.parse(readFileSync(join(dir, 'app', 'release.json'), 'utf8'));
  console.log(`Checking Outpace ${release.version} in ${dir} on ${process.platform} ${process.arch}`);

  const first = spawn(node, [join(dir, 'start.mjs')], { cwd: dir, env: { ...process.env, OUTPACE_OPEN: 'none' }, stdio: ['ignore', 'pipe', 'pipe'] });
  first.stdout.on('data', (data) => (output += data));
  first.stderr.on('data', (data) => (output += data));
  await until('the first start serves', up);
  const { json: version } = await api('version');
  if (version.version !== release.version) {
    fail(`It says it is ${version.version}, and the download is ${release.version}`);
  }
  await until('it adds itself to the menu', () => existsSync(places.menu) && (!win || existsSync(places.desktop)) && output.includes('Outpace is now in'), 60);
  menuEntryIsRight();

  const before = (await api('login-start')).json;
  if (before.platform !== process.platform || before.on !== false) {
    fail(`Before the switch is touched it says ${JSON.stringify(before)}`);
  }
  if ((await api('login-start', 'PUT', { on: 'yes' })).status !== 400) {
    fail('The switch took something that is not on or off');
  }
  const on = await api('login-start', 'PUT', { on: true });
  if (on.status !== 200 || on.json.on !== true || !existsSync(places.login)) {
    fail(`Switched on, it says ${JSON.stringify(on)} and the login entry ${existsSync(places.login) ? 'exists' : 'is missing'}`);
  }
  ok('the switch turns starting at login on');
  await stop();

  openFromMenu();
  await until('opening it from the menu starts it', up);
  await stop();

  logIn();
  await until('logging in starts it', up);
  const off = await api('login-start', 'PUT', { on: false });
  if (off.json.on !== false || existsSync(places.login)) {
    fail(`Switched off, it says ${JSON.stringify(off)} and the login entry ${existsSync(places.login) ? 'is still there' : 'is gone'}`);
  }
  ok('the switch turns starting at login off');
  if (mac) {
    execFileSync('launchctl', ['bootout', `gui/${process.getuid()}/com.outpace.app`]);
  } else {
    await stop();
  }
  console.log('Everything works.');
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`\nFAILED: ${err.message}\n\nWhat Outpace printed on its first start:\n${output}`);
    const log = join(home, 'outpace.log');
    if (existsSync(log)) {
      console.error(`\nWhat it printed when started at login:\n${readFileSync(log, 'utf8')}`);
    }
    process.exit(1);
  },
);
