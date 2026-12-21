import { existsSync, mkdtempSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apply, install, loginStart, setLoginStart, shortcuts, type Place, type Step } from './install.ts';

const place = (platform: string, over: Partial<Place> = {}): Place => ({
  platform,
  env: {},
  user: platform === 'win32' ? 'C:\\Users\\ada' : '/home/ada',
  install: platform === 'win32' ? 'D:\\apps\\outpace' : '/opt/my apps/outpace',
  home: platform === 'win32' ? 'C:\\Users\\ada\\AppData\\Local\\outpace' : '/home/ada/.local/share/outpace',
  web: platform === 'win32' ? 'D:\\apps\\outpace\\app\\dist' : '/opt/my apps/outpace/app/dist',
  ...over,
});
const textOf = (steps: Step[], path: string) => {
  const step = steps.find((s) => s.path === path);
  return step?.kind === 'file' ? step.text : undefined;
};

describe('the entries a downloaded copy adds', () => {
  it('on Windows, puts a minimised shortcut in the Start menu and on the desktop, and one in Startup for login', () => {
    const s = shortcuts(place('win32', { env: { APPDATA: 'C:\\Users\\ada\\AppData\\Roaming' } }))!;
    const programs = 'C:\\Users\\ada\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs';
    const icon = 'C:\\Users\\ada\\AppData\\Local\\outpace\\outpace.ico';
    expect(s.menu.filter((step) => step.kind === 'link')).toEqual([
      { kind: 'link', path: `${programs}\\Outpace.lnk`, target: 'D:\\apps\\outpace\\outpace.cmd', icon },
      { kind: 'link', path: 'Desktop:Outpace.lnk', target: 'D:\\apps\\outpace\\outpace.cmd', icon },
    ]);
    expect(s.mark).toBe(`${programs}\\Startup\\Outpace.lnk`);
    const atLogin = 'C:\\Users\\ada\\AppData\\Local\\outpace\\start-at-login.cmd';
    expect(s.login.at(-1)).toEqual({ kind: 'link', path: s.mark, target: atLogin, icon });
    expect(textOf(s.login, atLogin)).toBe('@echo off\r\ntitle Outpace\r\nset OUTPACE_OPEN=none\r\ncall "D:\\apps\\outpace\\outpace.cmd"\r\n');
  });

  it('on a Mac, makes an app that opens the launcher, and a login item that runs without a window', () => {
    const s = shortcuts(place('darwin', { user: '/Users/ada', install: "/Users/ada/Ada's apps/outpace", home: '/Users/ada/Library/Application Support/outpace' }))!;
    const run = s.menu.find((step) => step.path === '/Users/ada/Applications/Outpace.app/Contents/MacOS/Outpace');
    expect(run).toMatchObject({ mode: 0o755, text: `#!/bin/sh\nexec open '/Users/ada/Ada'\\''s apps/outpace/outpace.command'\n` });
    expect(textOf(s.menu, '/Users/ada/Applications/Outpace.app/Contents/Info.plist')).toContain('<key>CFBundleExecutable</key>\n  <string>Outpace</string>');
    expect(s.mark).toBe('/Users/ada/Library/LaunchAgents/com.outpace.app.plist');
    const agent = textOf(s.login, s.mark)!;
    expect(agent).toContain("<string>/Users/ada/Ada's apps/outpace/runtime/node</string>\n    <string>/Users/ada/Ada's apps/outpace/start.mjs</string>");
    expect(agent).toContain('<key>OUTPACE_OPEN</key>\n    <string>none</string>');
    expect(agent).toContain('<key>RunAtLoad</key>\n  <true/>');
  });

  it('on Linux, writes a menu entry that opens a terminal and an autostart entry that does not', () => {
    const s = shortcuts(place('linux', { env: { XDG_DATA_HOME: '/data', XDG_CONFIG_HOME: '/config' } }))!;
    const menu = textOf(s.menu, '/data/applications/outpace.desktop')!;
    expect(menu).toContain('Exec="/opt/my apps/outpace/outpace.sh"\n');
    expect(menu).toContain('Terminal=true\n');
    expect(menu).toContain('Icon=/home/ada/.local/share/outpace/outpace.png\n');
    expect(s.mark).toBe('/config/autostart/outpace.desktop');
    const login = textOf(s.login, s.mark)!;
    expect(login).toContain('Exec=env OUTPACE_OPEN=none "/opt/my apps/outpace/outpace.sh"\n');
    expect(login).toContain('Terminal=false\n');
    expect(shortcuts(place('linux'))!.mark).toBe('/home/ada/.config/autostart/outpace.desktop');
  });

  it('has none on a platform it does not know', () => {
    expect(shortcuts(place('freebsd'))).toBeNull();
  });
});

describe('on this disk', () => {
  const made = () => {
    const root = mkdtempSync(join(tmpdir(), 'outpace-install-'));
    const dirs = { user: join(root, 'user'), install: join(root, 'unzipped'), home: join(root, 'home'), web: join(root, 'web') };
    for (const dir of Object.values(dirs)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(join(dirs.web, 'icon-512.png'), 'png');
    return { ...dirs, s: shortcuts({ platform: 'linux', env: {}, ...dirs })! };
  };
  const never = async () => {
    throw new Error('no shortcut is made here');
  };

  it('adds the menu entry once, leaves a deleted one deleted, and writes it again when the copy moves', async () => {
    const { s, user, home, web } = made();
    const entry = join(user, '.local', 'share', 'applications', 'outpace.desktop');
    expect(await install(s, home, never)).toBe(true);
    expect(readFileSync(entry, 'utf8')).toContain(`Exec="${s.install}/outpace.sh"`);
    expect(readFileSync(join(home, 'outpace.png'), 'utf8')).toBe('png');
    writeFileSync(entry, 'the user changed this');
    expect(await install(s, home, never)).toBe(false);
    expect(readFileSync(entry, 'utf8')).toBe('the user changed this');
    const moved = shortcuts({ platform: 'linux', env: {}, user, home, web, install: '/somewhere/else' })!;
    expect(await install(moved, home, never)).toBe(true);
    expect(readFileSync(entry, 'utf8')).toContain('Exec="/somewhere/else/outpace.sh"');
  });

  it('starts at login when switched on, stops when switched off, and follows a copy that moved', async () => {
    const { s, user, home, web } = made();
    expect(loginStart(s, 'linux')).toEqual({ platform: 'linux', on: false });
    await setLoginStart(s, { on: true }, never);
    expect(loginStart(s, 'linux')).toEqual({ platform: 'linux', on: true });
    const moved = shortcuts({ platform: 'linux', env: {}, user, home, web, install: '/somewhere/else' })!;
    await install(moved, home, never);
    expect(readFileSync(s.mark, 'utf8')).toContain('"/somewhere/else/outpace.sh"');
    await setLoginStart(s, { on: false }, never);
    expect(existsSync(s.mark)).toBe(false);
    expect(loginStart(s, 'linux')).toEqual({ platform: 'linux', on: false });
  });

  it('refuses anything but on or off, and a copy run from its code', async () => {
    const { s } = made();
    await expect(setLoginStart(s, { on: 'yes' }, never)).rejects.toThrow('Say on or off');
    await expect(setLoginStart(null, { on: true }, never)).rejects.toThrow('cannot start itself');
    expect(loginStart(null)).toEqual({ platform: null, on: false });
  });

  it('hands Windows shortcuts to Windows, after the files they point at', async () => {
    const { home } = made();
    const file = join(home, 'a', 'run.sh');
    const asked: Step[][] = [];
    const steps: Step[] = [
      { kind: 'link', path: 'Desktop:Outpace.lnk', target: file, icon: 'icon' },
      { kind: 'file', path: file, text: '#!/bin/sh\n', mode: 0o755 },
    ];
    await apply(steps, async (links) => {
      expect(existsSync(file)).toBe(true);
      asked.push(links);
    });
    expect(asked).toEqual([[steps[0]]]);
    expect(statSync(file).mode & 0o777).toBe(0o755);
  });
});
