// Everything a journey stands on: a throwaway Outpace from e2e/app.ts, a gate in front of it that can make the server
// sleep, a browser context, and the step recorder. Made-up data only.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, connect, type AddressInfo, type Server, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core';
import { startApp, type App } from '../../../../e2e/app.ts';
import { formatter, type Format } from '../../../../web/src/lib/format.ts';
import { STRINGS, type Lang, type Strings } from '../../../../web/src/lib/i18n.ts';
import type { View } from '../../../../shared/view.ts';

export const HOME = process.env.OUTPACE_VERIFY_DIR ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'outpace-verify');
// The owner's real server and its Tailscale front. Nothing here may ever talk to them.
export const FORBIDDEN_PORTS = [8790, 8443];

export type Screen = 'desktop' | 'phone';
export const SCREENS: Record<Screen, { viewport: { width: number; height: number }; hasTouch: boolean; isMobile: boolean }> = {
  desktop: { viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
};

export interface Gate {
  url: string;
  port: number;
  sleep(): void;
  refuse(): Promise<void>;
  wake(): Promise<void>;
  close(): Promise<void>;
}

// A sleeping computer doesn't refuse a connection, it just never answers, and `setOffline` can't show that. The browser
// talks to this gate, which forwards to the app until told to swallow everything (asleep) or stop listening (refused).
export async function startGate(target: number): Promise<Gate> {
  const live = new Set<Socket>();
  const links = new Map<Socket, Socket>();
  let mode: 'up' | 'asleep' | 'refused' = 'up';

  const accept = (client: Socket) => {
    live.add(client);
    client.on('close', () => live.delete(client));
    client.on('error', () => {});
    if (mode === 'asleep') {
      return;
    }
    const app = connect(target, '127.0.0.1');
    live.add(app);
    links.set(client, app);
    app.on('close', () => live.delete(app));
    app.on('error', () => client.destroy());
    client.pipe(app);
    app.pipe(client);
  };

  let server: Server = createServer(accept);
  const listen = (port: number) => new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  await listen(0);
  const port = (server.address() as AddressInfo).port;
  if (FORBIDDEN_PORTS.includes(port)) {
    throw new Error(`Refusing reserved port ${port}`);
  }
  const dropAll = () => {
    for (const socket of live) {
      socket.destroy();
    }
    links.clear();
  };

  return {
    url: `http://localhost:${port}`,
    port,
    sleep() {
      mode = 'asleep';
      // Connections already open go silent too, as they would when the lid closes.
      for (const [client, app] of links) {
        client.unpipe(app);
        app.unpipe(client);
      }
    },
    async refuse() {
      mode = 'refused';
      await new Promise<void>((done) => {
        server.close(() => done());
        dropAll();
      });
    },
    // What was held is dropped, not delivered. A real computer might still deliver it: see the offline Gotchas.
    async wake() {
      dropAll();
      if (mode === 'refused') {
        server = createServer(accept);
        await listen(port);
      }
      mode = 'up';
    },
    async close() {
      dropAll();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

const FUND = 'TEFAS:AAA';

async function post(app: App, path: string, body: unknown) {
  // Rates for an old day arrive a moment after the first write, and the server answers 503 until then.
  for (let i = 0; ; i++) {
    const res = await app.post(path, body);
    if (res.ok) {
      return;
    }
    if (res.status !== 503 || i > 100) {
      throw new Error(`Seed ${path} answered ${res.status}: ${await res.text()}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

export const viewOf = async (app: App) => (await (await fetch(`${app.url}/api/v1/view`)).json()) as View;

// A small made-up ledger: two funds, lira cash, sales across two years with one loss, and a balance change.
export async function seedLedger(app: App) {
  const trade = (kind: 'buy' | 'sell', asset: string, day: string, qty: number, price: number) => post(app, '/entries', { kind, day, ccy: 'TRY', asset, qty, price, fee: 0, funding: 'external' });
  await post(app, '/entries', { kind: 'deposit', day: '2025-10-06', ccy: 'TRY', amount: 500_000 });
  await trade('buy', FUND, '2025-10-06', 100, 2);
  await trade('sell', FUND, '2025-12-01', 10, 3);
  await trade('buy', 'TEFAS:CCC', '2026-01-05', 50, 2);
  await trade('sell', 'TEFAS:CCC', '2026-03-02', 10, 1.5);
  for (let i = 0; i < 12; i++) {
    const day = new Date(Date.UTC(2026, 1, 2 + i * 14)).toISOString().slice(0, 10);
    await trade('sell', FUND, day, 1, 3);
  }
  await post(app, '/balance', { asset: FUND, units: 70, day: '2026-09-07' });
  for (let i = 0; i < 100; i++) {
    const view = await viewOf(app).catch(() => null);
    if (view && view.holdings.some((h) => h.id === FUND) && view.holdings.some((h) => h.id === 'TEFAS:CCC') && view.unpriced.length === 0) {
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('The seeded ledger never priced');
}

export interface StepResult {
  journey: string;
  step: string;
  ok: boolean;
  ms: number;
  error?: string;
  notes: string[];
  shot?: string;
}

const PROBLEM_TEXT = /\b(NaN|undefined|Infinity)\b|\[object Object\]/;

export interface Ctx {
  app: App;
  gate: Gate;
  page: Page;
  context: BrowserContext;
  browser: Browser;
  lang: Lang;
  screen: Screen;
  s: Strings;
  f: Format;
  dialogs: string[];
  open(path: string, query?: string): Promise<void>;
  // A click on a desktop, a real tap on a phone.
  hit(target: Locator): Promise<void>;
  // Label text, exactly: "Amount" must not find "Amount sold".
  field(scope: Locator, label: string): Locator;
  view(): Promise<View>;
  step(name: string, fn: () => Promise<void>): Promise<void>;
  note(text: string): void;
  // Offline steps expect failed requests.
  quietNetwork(on: boolean): void;
}

export interface Run {
  dir: string;
  results: StepResult[];
  log(line: string): void;
}

export async function withCtx(browser: Browser, run: Run, name: string, lang: Lang, screen: Screen, seed: 'ledger' | 'empty', journey: (c: Ctx) => Promise<void>) {
  const label = `${name}/${lang}-${screen}`;
  const dir = join(run.dir, name, `${lang}-${screen}`);
  mkdirSync(dir, { recursive: true });
  const app = await startApp();
  if (FORBIDDEN_PORTS.includes(Number(new URL(app.url).port))) {
    app.stop();
    throw new Error('The app landed on a reserved port');
  }
  const gate = await startGate(Number(new URL(app.url).port));
  const context = await browser.newContext({ ...SCREENS[screen], locale: lang === 'tr' ? 'tr-TR' : 'en-GB', timezoneId: 'Europe/Istanbul' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  let found: string[] = [];
  let quiet = false;
  const notes: string[] = [];
  const dialogs: string[] = [];
  page.on('pageerror', (e) => found.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !quiet && !/Failed to load resource/.test(m.text())) {
      found.push(`console: ${m.text()}`);
    }
  });
  page.on('response', (r) => {
    if (r.status() >= 500 && !quiet) {
      found.push(`${r.status()} from ${r.url()}`);
    }
  });
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.accept();
  });

  let index = 0;
  const c: Ctx = {
    app,
    gate,
    page,
    context,
    browser,
    lang,
    screen,
    s: STRINGS[lang],
    f: formatter(lang),
    dialogs,
    async open(path, query = '') {
      await page.goto(`${gate.url}${path}?${[query, `lang=${lang}`].filter(Boolean).join('&')}`);
      await page.getByRole('heading').first().waitFor();
    },
    hit: (target) => (screen === 'phone' ? target.tap() : target.click()),
    field: (scope, label) => scope.locator('label').filter({ has: page.locator('span').getByText(label, { exact: true }) }).locator('input, select').first(),
    view: () => viewOf(app),
    note: (text) => notes.push(text),
    quietNetwork(on) {
      quiet = on;
    },
    async step(step, fn) {
      const started = Date.now();
      notes.length = 0;
      found = [];
      let error: string | undefined;
      try {
        await fn();
        const text = await page.locator('body').innerText({ timeout: 3000 });
        const bad = PROBLEM_TEXT.exec(text);
        if (bad) {
          throw new Error(`The page shows "${bad[0]}": ${text.slice(Math.max(0, bad.index - 60), bad.index + 40)}`);
        }
        const over = (await page.evaluate('document.documentElement.scrollWidth - innerWidth')) as number;
        if (over > 0) {
          throw new Error(`The page scrolls sideways by ${over}px`);
        }
        if (found.length > 0) {
          throw new Error(found.join('; '));
        }
      } catch (e) {
        error = (e as Error).message.split('\n').slice(0, 6).join(' | ');
      }
      index += 1;
      const stem = `${String(index).padStart(2, '0')}-${step}`;
      const shot = join(dir, `${stem}.png`);
      await page.screenshot({ path: shot }).catch(() => {});
      const aria = await page.locator('body').ariaSnapshot({ timeout: 3000 }).catch(() => '');
      writeFileSync(join(dir, `${stem}.aria.txt`), aria);
      const result: StepResult = { journey: label, step, ok: !error, ms: Date.now() - started, error, notes: [...notes], shot };
      run.results.push(result);
      run.log(`${error ? 'FAIL' : 'pass'} ${label} ${step} ${result.ms}ms${notes.length ? ` (${notes.join('; ')})` : ''}${error ? `\n     ${error}` : ''}`);
    },
  };
  try {
    if (seed === 'ledger') {
      await seedLedger(app);
    }
    await journey(c);
  } catch (e) {
    run.results.push({ journey: label, step: 'journey', ok: false, ms: 0, error: (e as Error).message, notes: [] });
    run.log(`FAIL ${label} journey\n     ${(e as Error).message}`);
  } finally {
    await context.close().catch(() => {});
    await gate.close().catch(() => {});
    app.stop();
  }
}
