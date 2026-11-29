import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, inject } from 'vitest';
import { startApp, type App } from './app.ts';

export const FUND = 'TEFAS:AAA';
export const buyFund = (qty: number, day = '2026-01-05') => ({ kind: 'buy', day, ccy: 'TRY', asset: FUND, qty, price: 2, fee: 0, funding: 'external' });

export let browser: Browser;
export let app: App;
export let page: Page;
let failures: string[];

async function seed() {
  await app.post('/entries', { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 250_000 });
  await app.post('/entries', buyFund(100));
  for (let i = 0; i < 100 && !(await app.holding(FUND)); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

export const open = async (path: string, lang = 'en') => {
  await page.goto(`${app.url}${path}?lang=${lang}`);
  await page.getByRole('heading').first().waitFor();
};
export const balance = () => page.locator('form').first();
export const entry = () => page.locator('form').first();
export const openBalance = (path = 'en') => page.getByRole('button', { name: path === 'tr' ? 'Bakiyeyi ayarla' : 'Set balance' }).click();
export const openEntry = () => page.getByRole('button', { name: 'Add a transaction' }).click();
export const openFund = async () => {
  await open('/');
  await page.getByRole('row', { name: /^.*AAA/ }).first().click();
  await page.getByRole('button', { name: 'Update' }).click();
};

// Each test file that imports this gets the hooks below, and its own browser.
beforeAll(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
});
afterAll(async () => {
  await browser.close();
});

beforeEach(async () => {
  app = await startApp(inject('web'));
  await seed();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
});
afterEach(async () => {
  await page.close();
  app.stop();
  expect(failures).toEqual([]);
});
