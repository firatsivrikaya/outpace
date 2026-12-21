import { execFile } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, posix, win32 } from 'node:path';

// How a downloaded copy becomes an app the computer knows: an entry in the Start menu or the app menu, and a file
// whose presence means "start Outpace when I log in". Each platform's entries are a list of steps, worked out
// without touching the disk, so the list is what the tests read.

type Env = Record<string, string | undefined>;

export type Step =
  | { kind: 'file'; path: string; text: string; mode: number }
  | { kind: 'copy'; path: string; from: string }
  // A Windows shortcut, opened minimised. `Desktop:` at the start of its path stands for the user's desktop folder.
  | { kind: 'link'; path: string; target: string; icon: string };

export interface Shortcuts {
  // Where this copy was unzipped. The menu entries are written again when it moves.
  install: string;
  menu: Step[];
  login: Step[];
  // The file whose presence means Outpace starts at login.
  mark: string;
}

export interface Place {
  platform: string;
  env: Env;
  user: string;
  // The unzipped download: the launcher, start.mjs and runtime/.
  install: string;
  // Outpace's own data folder.
  home: string;
  // The running version's built web app, which holds the icons.
  web: string;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
// The quoting a desktop entry's Exec line asks for.
const exec = (s: string) => `"${s.replace(/[\\"`$]/g, '\\$&').replace(/%/g, '%%')}"`;

function windows({ env, user, install, home, web }: Place): Shortcuts {
  const { join: at } = win32;
  const programs = at(env.APPDATA ?? at(user, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const icon = at(home, 'outpace.ico');
  const launcher = at(install, 'outpace.cmd');
  const atLogin = at(home, 'start-at-login.cmd');
  const mark = at(programs, 'Startup', 'Outpace.lnk');
  const copy: Step = { kind: 'copy', path: icon, from: at(web, 'outpace.ico') };
  return {
    install,
    menu: [copy, { kind: 'link', path: at(programs, 'Outpace.lnk'), target: launcher, icon }, { kind: 'link', path: 'Desktop:Outpace.lnk', target: launcher, icon }],
    login: [
      copy,
      // Started at login, Outpace runs without opening its window.
      { kind: 'file', path: atLogin, text: ['@echo off', 'title Outpace', 'set OUTPACE_OPEN=none', `call "${launcher}"`, ''].join('\r\n'), mode: 0o644 },
      { kind: 'link', path: mark, target: atLogin, icon },
    ],
    mark,
  };
}

function mac({ user, install, home }: Place): Shortcuts {
  const { join: at } = posix;
  const bundle = at(user, 'Applications', 'Outpace.app', 'Contents');
  const mark = at(user, 'Library', 'LaunchAgents', 'com.outpace.app.plist');
  const plist = (body: string) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${body}</dict>\n</plist>\n`;
  const key = (name: string, value: string) => `  <key>${name}</key>\n  ${value}\n`;
  const text = (s: string) => `<string>${xml(s)}</string>`;
  return {
    install,
    menu: [
      {
        kind: 'file',
        path: at(bundle, 'Info.plist'),
        text: plist(
          key('CFBundleName', text('Outpace')) +
            key('CFBundleIdentifier', text('com.outpace.app')) +
            key('CFBundleExecutable', text('Outpace')) +
            key('CFBundlePackageType', text('APPL')) +
            key('LSUIElement', '<true/>'),
        ),
        mode: 0o644,
      },
      // Opens the launcher the way a double-click does, in a Terminal window that stops Outpace when it closes.
      { kind: 'file', path: at(bundle, 'MacOS', 'Outpace'), text: `#!/bin/sh\nexec open ${sh(at(install, 'outpace.command'))}\n`, mode: 0o755 },
    ],
    login: [
      {
        kind: 'file',
        path: mark,
        text: plist(
          key('Label', text('com.outpace.app')) +
            key('ProgramArguments', `<array>\n    ${text(at(install, 'runtime', 'node'))}\n    ${text(at(install, 'start.mjs'))}\n  </array>`) +
            key('EnvironmentVariables', `<dict>\n    <key>OUTPACE_OPEN</key>\n    <string>none</string>\n  </dict>`) +
            key('RunAtLoad', '<true/>') +
            key('StandardOutPath', text(at(home, 'outpace.log'))) +
            key('StandardErrorPath', text(at(home, 'outpace.log'))),
        ),
        mode: 0o644,
      },
    ],
    mark,
  };
}

function linux({ env, user, install, home, web }: Place): Shortcuts {
  const { join: at } = posix;
  const icon = at(home, 'outpace.png');
  const launcher = at(install, 'outpace.sh');
  const mark = at(env.XDG_CONFIG_HOME || at(user, '.config'), 'autostart', 'outpace.desktop');
  const copy: Step = { kind: 'copy', path: icon, from: at(web, 'icon-512.png') };
  const entry = (run: string, terminal: boolean) =>
    ['[Desktop Entry]', 'Type=Application', 'Name=Outpace', 'Comment=Portfolio tracker', `Exec=${run}`, `Icon=${icon}`, `Terminal=${terminal}`, 'Categories=Office;Finance;', ''].join('\n');
  return {
    install,
    menu: [copy, { kind: 'file', path: at(env.XDG_DATA_HOME || at(user, '.local', 'share'), 'applications', 'outpace.desktop'), text: entry(exec(launcher), true), mode: 0o644 }],
    login: [copy, { kind: 'file', path: mark, text: entry(`env OUTPACE_OPEN=none ${exec(launcher)}`, false), mode: 0o644 }],
    mark,
  };
}

export function shortcuts(place: Place): Shortcuts | null {
  if (place.platform === 'win32') {
    return windows(place);
  }
  if (place.platform === 'darwin') {
    return mac(place);
  }
  return place.platform === 'linux' ? linux(place) : null;
}

// `*` and `|` can't be in a Windows path, so they separate the shortcuts and their fields.
const LINKS = `
$shell = New-Object -ComObject WScript.Shell
foreach ($line in $env:OUTPACE_LINKS.Split('*')) {
  $path, $target, $icon = $line.Split('|')
  if ($path.StartsWith('Desktop:')) {
    $path = Join-Path $shell.SpecialFolders.Item('Desktop') $path.Substring(8)
  }
  New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $target
  $link.WorkingDirectory = Split-Path $target
  $link.IconLocation = $icon
  $link.WindowStyle = 7
  $link.Description = 'Outpace'
  $link.Save()
}`;

// Windows keeps a shortcut's fields in a binary file that only Windows writes, so PowerShell writes it.
function link(links: Extract<Step, { kind: 'link' }>[]) {
  return new Promise<void>((resolve, reject) => {
    const env = { ...process.env, OUTPACE_LINKS: links.map((l) => [l.path, l.target, l.icon].join('|')).join('*') };
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(LINKS, 'utf16le').toString('base64')], { env, timeout: 30_000, windowsHide: true }, (err) =>
      err ? reject(new Error(`Windows could not make the shortcut: ${err.message.split('\n')[0]}`)) : resolve(),
    );
  });
}

// Running the same steps again leaves the same files.
export async function apply(steps: Step[], makeLinks = link) {
  for (const step of steps) {
    if (step.kind === 'link') {
      continue;
    }
    mkdirSync(dirname(step.path), { recursive: true });
    if (step.kind === 'copy') {
      copyFileSync(step.from, step.path);
    } else {
      if (!existsSync(step.path) || readFileSync(step.path, 'utf8') !== step.text) {
        writeFileSync(step.path, step.text);
      }
      chmodSync(step.path, step.mode);
    }
  }
  const links = steps.filter((step) => step.kind === 'link');
  if (links.length > 0) {
    await makeLinks(links);
  }
}

// The copy this process runs from, or null when Outpace runs from its code and there is nothing to point a shortcut at.
export function here(env: Env = process.env, platform: string = process.platform): Shortcuts | null {
  const install = env.OUTPACE_INSTALL;
  const home = env.OUTPACE_HOME;
  return install && home ? shortcuts({ platform, env, user: homedir(), install, home, web: join(import.meta.dirname, '..', 'dist') }) : null;
}

export interface LoginStart {
  // Null where Outpace can't start itself at login.
  platform: string | null;
  on: boolean;
}

export function loginStart(s: Shortcuts | null, platform: string = process.platform): LoginStart {
  return { platform: s ? platform : null, on: s !== null && existsSync(s.mark) };
}

export async function setLoginStart(s: Shortcuts | null, raw: unknown, makeLinks = link) {
  const on = (raw as { on?: unknown } | null)?.on;
  if (!s || typeof on !== 'boolean') {
    throw new Error(s ? 'Say on or off' : 'This copy of Outpace cannot start itself at login');
  }
  if (on) {
    await apply(s.login, makeLinks);
  } else {
    // It takes effect at the next login. The Outpace that is running now keeps running.
    rmSync(s.mark, { force: true });
  }
}

// Adds Outpace to the menu the first time a copy runs, and again when the copy has moved. A shortcut the user
// deleted stays deleted.
export async function install(s: Shortcuts, home: string, makeLinks = link) {
  const note = join(home, 'shortcuts.json');
  const noted = existsSync(note) ? (JSON.parse(readFileSync(note, 'utf8')) as { install?: string }).install : undefined;
  if (noted === s.install) {
    return false;
  }
  await apply(s.menu, makeLinks);
  if (existsSync(s.mark)) {
    await apply(s.login, makeLinks);
  }
  writeFileSync(note, JSON.stringify({ install: s.install }));
  return true;
}
