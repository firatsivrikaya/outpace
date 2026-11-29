import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { removeBuild, startApp, type App } from './app.ts';

const FUND = 'TEFAS:AAA';
const buyFund = (qty: number, day = '2026-01-05') => ({ kind: 'buy', day, ccy: 'TRY', asset: FUND, qty, price: 2, fee: 0, funding: 'external' });

let browser: Browser;
let app: App;
let page: Page;
let failures: string[];

async function seed() {
  await app.post('/entries', { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 250_000 });
  await app.post('/entries', buyFund(100));
  for (let i = 0; i < 100 && !(await app.holding(FUND)); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

const open = async (path: string, lang = 'en') => {
  await page.goto(`${app.url}${path}?lang=${lang}`);
  await page.getByRole('heading').first().waitFor();
};
const balance = () => page.locator('form').first();
const entry = () => page.locator('form').first();
const openBalance = (path = 'en') => page.getByRole('button', { name: path === 'tr' ? 'Bakiyeyi ayarla' : 'Set balance' }).click();
const openEntry = () => page.getByRole('button', { name: 'Add a transaction' }).click();
const openFund = async () => {
  await open('/');
  await page.getByRole('row', { name: /^.*AAA/ }).first().click();
  await page.getByRole('button', { name: 'Update' }).click();
};

beforeAll(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
});
afterAll(async () => {
  await browser.close();
  removeBuild();
});

beforeEach(async () => {
  app = await startApp();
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

describe('typing numbers', () => {
  it('reads 300.000 in Turkish as three hundred thousand, not 300', async () => {
    await open('/transactions', 'tr');
    await openBalance('tr');
    await balance().locator('select').first().selectOption('TRY');
    await balance().locator('input').first().fill('300.000');
    await balance().getByRole('button').click();
    await balance().getByRole('status').waitFor();
    expect((await app.holding('CASH:TRY'))?.qty).toBeCloseTo(300_000, 6);
  });

  it('refuses spaces instead of emptying the balance', async () => {
    await open('/transactions');
    await openBalance();
    await balance().locator('select').first().selectOption('TRY');
    await balance().locator('input').first().fill('   ');
    await balance().getByRole('button').click();
    await balance().getByText("That isn't a number").waitFor();
    expect(await app.entries()).toHaveLength(2);
  });

  it('reads 1.234,56 as a quantity instead of selling the fund', async () => {
    await open('/transactions', 'tr');
    await openBalance('tr');
    await balance().locator('select').first().selectOption(FUND);
    await balance().locator('select').nth(1).selectOption('units');
    await balance().locator('input').first().fill('1.234,56');
    await balance().getByRole('button').click();
    await balance().getByRole('status').waitFor();
    expect((await app.holding(FUND))?.qty).toBeCloseTo(1234.56, 6);
  });
});

describe('a fund not held yet', () => {
  it('starts from Set balance with its code', async () => {
    await open('/transactions');
    await openBalance();
    await balance().locator('select').first().selectOption('new');
    await balance().getByLabel('Fund code').fill('ccc');
    await balance().getByLabel('You hold').fill('1000');
    await balance().getByText(/at .* is .* units/).waitFor();
    await balance().getByRole('button', { name: 'Set balance' }).click();
    await balance().getByRole('status').waitFor();
    expect((await app.holding('TEFAS:CCC'))?.value.TRY).toBeCloseTo(1000, 6);
  });
});

describe('what a save replaces', () => {
  it('shows the recorded cash balance, and the new one once saved', async () => {
    await open('/transactions');
    await openBalance();
    await balance().locator('select').first().selectOption('TRY');
    const held = (await app.holding('CASH:TRY'))?.qty ?? 0;
    const shown = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(held);
    await balance().getByText(new RegExp(`^Recorded for .*: ₺${shown.replace(/[.,]/g, '\\$&')}$`)).waitFor();
    await balance().locator('input').first().fill('500');
    await balance().getByRole('button').click();
    await balance().getByRole('status').waitFor();
    await balance().getByText(/^Recorded for .*: ₺500\.00$/).waitFor();
  });

  it('announces a failed save as an alert', async () => {
    await open('/transactions');
    await openBalance();
    await balance().locator('select').first().selectOption('TRY');
    await balance().locator('input').first().fill('abc');
    await balance().getByRole('button').click();
    expect(await balance().getByRole('alert').innerText()).toMatch(/isn.t a number/);
  });

  it('shows a fund holding in units and money, and its price when correcting it', async () => {
    await openFund();
    await page.locator('td form').getByText(/^Recorded for .*: [\d,.]+ units, ₺[\d,.]+$/).waitFor();
    await page.getByRole('radio', { name: 'Price' }).click();
    await page.locator('td form').getByText(/^Recorded for .*: ₺[\d,.]+$/).waitFor();
  });
});

describe('the Update panel', () => {
  it('previews and sets what is held by quantity', async () => {
    await openFund();
    await page.getByLabel('Enter as').selectOption('units');
    await page.getByLabel('You hold').fill('60');
    await expect.poll(() => page.locator('td form [aria-live]').textContent()).toContain('60 ×');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Balance set.').waitFor();
    expect((await app.holding(FUND))?.qty).toBeCloseTo(60, 6);
  });

  it('corrects a past price, lists it, and undoes it', async () => {
    await openFund();
    await page.getByRole('radio', { name: 'Price' }).click();
    await page.locator('td form').getByLabel('Date').fill('2026-03-02');
    await page.getByLabel('Correct price').fill('3,5');
    await expect.poll(() => page.locator('td form [aria-live]').textContent()).toContain('becomes');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Price corrected.').waitFor();
    expect((await app.holding(FUND))?.priceEdits).toEqual([{ day: '2026-03-02', price: 3.5 }]);

    await page.getByRole('button', { name: 'Update' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Correction undone.').waitFor();
    expect((await app.holding(FUND))?.priceEdits ?? []).toEqual([]);
  });

  it('keeps a correction when the new price is not a number', async () => {
    await app.post('/entries', { kind: 'deposit', day: '2026-02-02', ccy: 'TRY', amount: 1 });
    await fetch(`${app.url}/api/v1/price`, { method: 'PUT', body: JSON.stringify({ asset: FUND, day: '2026-03-02', price: 3.5 }) });
    await openFund();
    await page.getByRole('radio', { name: 'Price' }).click();
    await page.getByLabel('Correct price').fill('abc');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText("That isn't a number").waitFor();
    expect((await app.holding(FUND))?.priceEdits).toEqual([{ day: '2026-03-02', price: 3.5 }]);
  });
});

describe('transactions', () => {
  const pick = async (kind: string) => {
    await open('/transactions');
    await openEntry();
    await entry().getByLabel('Type').selectOption(kind);
    await entry().getByPlaceholder('Ticker or name').fill('AAA');
    await entry().getByRole('button', { name: /AAA.*TEFAS/ }).first().click();
  };

  it('fills in a held price, shows the total, and adds the entry', async () => {
    await pick('buy');
    await expect.poll(() => entry().getByLabel('Unit price').inputValue()).not.toBe('');
    await entry().getByLabel('Quantity').fill('10');
    await entry().getByText(/^Total/).waitFor();
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByRole('status').waitFor();
    expect((await app.holding(FUND))?.qty).toBe(110);
  });

  it('looks up the price for something not held, on the chosen day', async () => {
    await open('/transactions');
    await openEntry();
    await entry().getByLabel('Date').fill('2026-03-02');
    await entry().getByPlaceholder('Ticker or name').fill('BBB');
    await entry().getByRole('button', { name: /BBB.*TEFAS/ }).first().click();
    await expect.poll(() => entry().getByLabel('Unit price').inputValue()).not.toBe('');
    const march = await entry().getByLabel('Unit price').inputValue();
    await entry().getByLabel('Date').fill('2026-10-01');
    await expect.poll(() => entry().getByLabel('Unit price').inputValue()).not.toBe(march);
  });

  it('keeps a price the user typed when the date changes', async () => {
    await pick('buy');
    await expect.poll(() => entry().getByLabel('Unit price').inputValue()).not.toBe('');
    await entry().getByLabel('Unit price').fill('9');
    await entry().getByLabel('Date').fill('2026-03-02');
    await page.waitForTimeout(300);
    expect(await entry().getByLabel('Unit price').inputValue()).toBe('9');
  });

  it('keeps a decimal quantity through a Turkish edit', async () => {
    await app.post('/entries', buyFund(1.234, '2026-02-02'));
    await open('/transactions', 'tr');
    await page.getByRole('row', { name: /1,234/ }).getByRole('button', { name: 'Düzenle' }).click();
    await expect.poll(() => entry().getByLabel('Miktar').inputValue()).toBe('1,234');
    await entry().getByRole('button', { name: 'Kaydet' }).click();
    await entry().getByText('Değişiklik kaydedildi.').waitFor();
    expect((await app.holding(FUND))?.qty).toBeCloseTo(101.234, 6);
  });

  it('refuses to sell more than was held', async () => {
    await pick('sell');
    await entry().getByLabel('Quantity').fill('500');
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByText("so you can't sell 500").waitFor();
    expect(await app.entries()).toHaveLength(2);
  });

  it('sells everything with Sell all', async () => {
    await pick('sell');
    await entry().getByRole('button', { name: 'Sell all' }).click();
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByRole('status').waitFor();
    expect(await app.holding(FUND)).toBeUndefined();
  });

  it('edits an entry, and Cancel leaves nothing behind in the form', async () => {
    await open('/transactions');
    await page.getByRole('row', { name: /Buy/ }).getByRole('button', { name: 'Edit' }).click();
    await page.getByText('Edit transaction').waitFor();
    expect(await entry().getByLabel('Quantity').inputValue()).toBe('100');
    await entry().getByRole('button', { name: 'Cancel' }).click();
    await openEntry();
    expect(await entry().getByLabel('Date').inputValue()).not.toBe('2026-01-05');

    await page.getByRole('row', { name: /Buy/ }).getByRole('button', { name: 'Edit' }).click();
    await entry().getByLabel('Quantity').fill('120');
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByText('Changes saved.').waitFor();
    expect((await app.holding(FUND))?.qty).toBe(120);
  });

  it('counts the sale being edited in Sell all', async () => {
    await app.post('/entries', { ...buyFund(5, '2026-02-02'), kind: 'sell' });
    await open('/transactions');
    await page.getByRole('row', { name: /Sell/ }).getByRole('button', { name: 'Edit' }).click();
    await entry().getByRole('button', { name: 'Sell all' }).click();
    expect(await entry().getByLabel('Quantity').inputValue()).toBe('100');
  });

  it('refuses to delete a buy a sale depends on', async () => {
    await app.post('/entries', { ...buyFund(50, '2026-02-02'), kind: 'sell' });
    await open('/transactions');
    page.on('dialog', (d) => void d.accept());
    await page.getByRole('row', { name: /Buy/ }).getByRole('button', { name: 'Remove' }).click();
    await page.getByText('too little').waitFor();
    expect(await app.entries()).toHaveLength(3);
  });
});

describe('the overview', () => {
  it('follows the currency switch, and remembers choices after a reload', async () => {
    await page.goto(app.url);
    await page.getByRole('radio', { name: /USD/ }).click();
    await page.getByRole('radio', { name: 'YTD' }).click();
    await page.getByText('US inflation').waitFor();
    await page.reload();
    await page.getByText('US inflation').waitFor();
    expect(await page.getByRole('radio', { name: 'YTD' }).getAttribute('aria-checked')).toBe('true');
  });

  it('draws the chart, reads a day with the keyboard, and hides it on Today', async () => {
    await page.goto(app.url);
    const chart = page.getByRole('img', { name: /What your money made/ });
    await chart.waitFor();
    await chart.focus();
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('radio', { name: 'Today' }).click();
    await chart.waitFor({ state: 'detached' });
  });

  it('shows the money put in, so value minus it is the gain', async () => {
    await page.goto(app.url);
    await page.getByText(/Money put in ₺250,200/).waitFor();
  });

  it('starts the phone chart simple, and turns a line on with its name', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app.url}/?sample`);
    const bist = page.getByRole('button', { name: 'BIST 100' });
    await bist.waitFor();
    expect(await bist.getAttribute('aria-pressed')).toBe('false');
    await bist.click();
    expect(await bist.getAttribute('aria-pressed')).toBe('true');
  });

  it('reads any day in the list beside the chart, with the keyboard', async () => {
    await page.goto(`${app.url}/?sample`);
    const chart = page.getByRole('img', { name: /What your money made/ });
    await chart.waitFor();
    const portfolio = page.getByRole('button', { name: 'Turkish inflation' });
    const today = await portfolio.textContent();
    await chart.focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('ArrowLeft');
    }
    await expect.poll(() => portfolio.textContent()).not.toBe(today);
  });

  it('shows a value only for lines that are on', async () => {
    await page.goto(`${app.url}/?sample`);
    const gold = page.getByRole('button', { name: 'Gold' });
    await gold.waitFor();
    expect(await gold.textContent()).toBe('Gold');
    await gold.click();
    expect(await gold.getAttribute('aria-pressed')).toBe('true');
    expect(await gold.textContent()).toMatch(/Gold.*₺/);
  });

  it('turns a line off by clicking it, and remembers', async () => {
    await page.goto(`${app.url}/?sample`);
    const nasdaq = page.getByRole('button', { name: 'Nasdaq 100' });
    await nasdaq.waitFor();
    expect(await nasdaq.getAttribute('aria-pressed')).toBe('true');
    await nasdaq.click();
    await page.reload();
    await nasdaq.waitFor();
    expect(await nasdaq.getAttribute('aria-pressed')).toBe('false');
  });

  it('says when too much is in one place, and lets the limit change', async () => {
    await page.goto(app.url);
    await page.getByText(/of your money is in lira/).waitFor();
    await page.getByText('Warning limits').click();
    await page.getByLabel('One currency (%)').fill('100');
    await page.getByLabel('One class (%)').fill('100');
    await page.getByLabel('One holding (%)').fill('100');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('status').waitFor();
    await expect.poll(() => page.getByText(/of your money is in lira/).count()).toBe(0);
  });

  it('sets a target allocation and says what to buy and sell', async () => {
    await page.goto(app.url);
    await page.getByText('Target allocation').click();
    await page.getByLabel('TEFAS funds (%)').fill('40');
    await page.getByRole('button', { name: 'Save' }).first().click();
    await page.getByText(/must add up to 100/).waitFor();
    await page.getByLabel('Gold (%)').fill('60');
    await page.getByRole('button', { name: 'Save' }).first().click();
    const gold = page.getByRole('row', { name: /^Gold/ });
    await gold.getByText(/Buy/).waitFor();
    await page.getByLabel('TEFAS funds (%)').fill('');
    await page.getByLabel('Gold (%)').fill('');
    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect.poll(() => gold.count()).toBe(0);
  });

  it('opens offline with the last numbers, says so, and refuses a write plainly', async () => {
    await open('/');
    await page.getByText('AAA').first().waitFor();
    await expect.poll(() => page.evaluate('!!navigator.serviceWorker.controller'), { timeout: 10_000 }).toBe(true);
    await page.reload();
    await page.getByText('AAA').first().waitFor();
    await page.context().setOffline(true);
    await page.reload();
    await page.getByText('AAA').first().waitFor();
    await page.getByText(/^Offline\. Numbers are from/).waitFor();
    await page.getByRole('button', { name: 'Transactions' }).first().click();
    await openEntry();
    await entry().getByLabel('Type').selectOption('deposit');
    await entry().getByLabel('Amount').fill('100');
    await entry().locator('button[type=submit]').click();
    await page.getByText(/Nothing was saved/).waitFor();
    await page.context().setOffline(false);
    await expect.poll(() => page.getByText(/^Offline\./).count(), { timeout: 15_000 }).toBe(0);
  });

  it('can be installed', async () => {
    const manifest = (await (await fetch(`${app.url}/manifest.webmanifest`)).json()) as { icons: { src: string }[] };
    expect(manifest).toMatchObject({ name: 'Outpace', display: 'standalone', start_url: '/' });
    for (const icon of manifest.icons) {
      expect((await fetch(`${app.url}${icon.src}`)).headers.get('content-type')).toBe('image/png');
    }
    expect((await fetch(`${app.url}/sw.js`)).headers.get('cache-control')).toBe('no-cache');
  });

  it('sorts what was sold, filters it by year, and opens one asset\'s history', async () => {
    await app.post('/entries', { kind: 'sell', day: '2026-02-02', ccy: 'TRY', asset: FUND, qty: 40, price: 3, fee: 0, funding: 'external' });
    await app.post('/entries', { kind: 'sell', day: '2026-02-03', ccy: 'TRY', asset: FUND, qty: 10, price: 3, fee: 0, funding: 'external' });
    await app.post('/balance', { asset: FUND, units: 45, day: '2026-02-10' });
    await open('/');
    const card = page.locator('[data-slot=card]', { hasText: 'What you made or lost' });
    const quantities = () => card.locator('tbody tr td:nth-child(3)').allInnerTexts();
    await expect.poll(quantities).toEqual(['10', '40']);
    await card.getByRole('button', { name: 'Date' }).click();
    await expect.poll(quantities).toEqual(['40', '10']);
    await expect.poll(() => card.getByRole('columnheader', { name: 'Date' }).getAttribute('aria-sort')).toBe('ascending');
    await card.getByRole('button', { name: /^2026/ }).click();
    await expect.poll(() => card.getByRole('button', { name: /^2026/ }).getAttribute('aria-pressed')).toBe('true');

    await card.getByRole('button', { name: 'Show AAA history' }).first().click();
    await card.getByRole('heading', { name: 'AAA' }).waitFor();
    await expect.poll(() => page.evaluate('document.activeElement?.tagName')).toBe('H3');
    await card.getByRole('cell', { name: /^Buy/ }).waitFor();
    await card.getByRole('cell', { name: /^Balance change/ }).waitFor();
    await card.getByText('Still held').waitFor();
    const colour = (name: RegExp) => card.getByRole('cell', { name }).first().locator('div').first().evaluate((el) => (globalThis as unknown as { getComputedStyle(e: unknown): { color: string } }).getComputedStyle(el).color);
    const [buy, sell, balance] = [await colour(/^Buy/), await colour(/^Sell/), await colour(/^Balance change/)];
    expect(new Set([buy, sell, balance]).size).toBe(3);
    await expect.poll(() => card.locator('tbody tr').first().locator('td').last().innerText()).toBe('45');
    await card.getByRole('button', { name: 'All assets' }).click();
    await expect.poll(() => card.getByRole('cell', { name: /^Buy/ }).count()).toBe(0);
    await expect.poll(() => page.evaluate('document.activeElement?.textContent')).toContain('All assets');
  });

  it('picks an asset from the menu, and sorts on a phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await app.post('/entries', { kind: 'sell', day: '2026-02-02', ccy: 'TRY', asset: FUND, qty: 40, price: 3, fee: 0, funding: 'external' });
    await open('/');
    const card = page.locator('[data-slot=card]', { hasText: 'What you made or lost' });
    await card.getByRole('button', { name: 'Sort' }).click();
    await page.getByRole('menuitemradio', { name: 'Biggest gain' }).click();
    await card.getByRole('button', { name: 'All assets' }).click();
    await page.getByRole('menuitemradio', { name: 'AAA' }).click();
    await card.getByRole('heading', { name: 'AAA' }).waitFor();
  });

  it('ranks the portfolio against where else the money could have gone', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    const race = page.locator('section', { hasText: 'If all your money had gone into' });
    await race.getByRole('row', { name: /^Your portfolio/ }).waitFor();
    const worth = await race.locator('tbody tr td:nth-child(2)').allInnerTexts();
    const amounts = worth.map((w) => Number(w.replace(/[^0-9.]/g, '')));
    expect(amounts.length).toBeGreaterThan(3);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect(await page.getByText(/^Same money/).count()).toBe(0);
  });

  it('shows what an open holding has made, and its whole record', async () => {
    await open('/');
    await page.getByText('Unrealized P&L').first().waitFor();
    await page.getByRole('row', { name: /^.*AAA/ }).first().click();
    await page.getByRole('columnheader', { name: 'Held after' }).waitFor();
    await page.getByRole('cell', { name: /^Buy/ }).waitFor();
  });

  it('names the period on each holding row, and heads the opened details Since purchase', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByText('Unrealized P&L · Since purchase').waitFor();
    await page.getByRole('radio', { name: 'Today' }).click();
    await page.getByRole('columnheader', { name: 'P&L · Today', exact: true }).waitFor();
    await page.getByRole('columnheader', { name: 'Return · Today', exact: true }).waitFor();
    expect(await page.getByRole('columnheader', { name: /^After inflation/ }).count()).toBe(0);
    await page.locator('tr[aria-expanded]').first().click();
    const details = page.getByRole('region', { name: 'Since purchase' });
    await details.getByText('Unrealized P&L').waitFor();
    await details.getByRole('columnheader', { name: 'Held after' }).waitFor();
    await page.getByRole('radio', { name: '1M' }).click();
    await page.getByRole('columnheader', { name: 'After inflation · 1M', exact: true }).waitFor();
    await page.getByRole('radio', { name: 'Since purchase' }).click();
    await page.getByRole('columnheader', { name: 'P&L', exact: true }).first().waitFor();
    await page.getByRole('columnheader', { name: 'Total return', exact: true }).waitFor();
    await page.getByRole('columnheader', { name: 'After inflation', exact: true }).waitFor();
  });

  it('gives a finger 44px targets on a touch screen, and keeps the mouse sizes compact', async () => {
    const sizes = async (touch: boolean) => {
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch });
      await phone.goto(`${app.url}/?sample&lang=en`);
      await phone.getByRole('radio', { name: 'Today' }).waitFor();
      const smallest = await phone.evaluate<number>(
        `Math.min(...[...document.querySelectorAll('button, [role=radio]')].flatMap((el) => { const r = el.getBoundingClientRect(); return r.width ? [Math.min(r.width, r.height)] : []; }))`,
      );
      await phone.close();
      return smallest;
    };
    expect(await sizes(true)).toBeGreaterThanOrEqual(44);
    expect(await sizes(false)).toBeLessThan(44);
  });

  it('heads the page and every card, so a screen reader can jump between them', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('heading', { level: 1, name: 'Overview' }).waitFor();
    await page.getByRole('heading', { level: 2, name: 'Holdings' }).waitFor();
    await page.getByRole('heading', { level: 2, name: 'Realized P&L' }).waitFor();
  });

  it('says the race verdict in words, and it agrees with the table', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('radio', { name: 'Since purchase' }).click();
    const race = page.getByRole('table').filter({ hasText: 'You’d have' });
    const names = (await race.getByRole('row').allInnerTexts()).slice(1).map((r) => r.split('\t')[0].trim());
    const you = names.indexOf('Your portfolio');
    const verdict = await page.getByText(/^You’re (ahead|behind)/).innerText();
    expect(verdict).toContain(`ahead of ${names.length - 1 - you} of ${names.length - 1}`);
    for (const name of names.slice(0, you)) {
      expect(verdict).toContain(name);
    }
    await race.getByRole('columnheader', { name: 'Option' }).waitFor();
  });

  it('says why Unrealized P&L differs from the gain at the top, on Since purchase only', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    const note = page.getByText(/^On what you still hold\./);
    await page.getByRole('radio', { name: 'Since purchase' }).click();
    await note.waitFor();
    await page.getByRole('radio', { name: '1M' }).click();
    await note.waitFor({ state: 'detached' });
  });

  it('leaves inflation out of Today and 1W, and brings it back from 1M', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    const race = page.getByRole('table').filter({ hasText: 'You’d have' });
    for (const period of ['Today', '1W']) {
      await page.getByRole('radio', { name: period }).click();
      await race.waitFor();
      expect(await race.getByText('Turkish inflation').count(), period).toBe(0);
      expect(await page.getByText('After inflation', { exact: true }).count(), period).toBe(0);
    }
    await page.getByRole('radio', { name: '1M' }).click();
    await race.getByText('Turkish inflation').waitFor();
    await page.getByText('After inflation', { exact: true }).first().waitFor();
  });

  it('says by the total how many held prices are old, matching the warning', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    const marker = await page.getByText(/^\d+ prices? from /).innerText();
    const warned = await page.getByRole('alert').filter({ hasText: /not answering|prices are from/ }).innerText();
    const tickers = warned.split('\n').flatMap((line) => line.slice(line.lastIndexOf('.') + 1).split(',').map((t) => t.trim()).filter(Boolean));
    expect(tickers.length).toBeGreaterThan(0);
    expect(marker).toMatch(new RegExp(`^${tickers.length} price`));
  });

  it('draws only the lines that are on, and previews an off one while its name is hovered', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('radio', { name: 'Since purchase' }).click();
    await page.getByRole('img', { name: /What your money made/ }).waitFor();
    const drawn = () => page.locator('svg[role=img] g[clip-path] path:not([stroke="transparent"])').count();
    const on = await page.locator('section', { hasText: 'The heavy line' }).locator('button[aria-pressed=true]').count();
    expect(await drawn()).toBe(on);
    await page.getByRole('button', { name: 'Gold', pressed: false }).hover();
    await expect.poll(drawn).toBe(on + 1);
    await page.mouse.move(0, 0);
    await expect.poll(drawn).toBe(on);
  });

  it('gives each asset class its own P&L and return on its row', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('radio', { name: '1M' }).click();
    const groups = page.getByRole('row').filter({ hasText: 'of portfolio' });
    await groups.first().waitFor();
    for (const row of await groups.all()) {
      const cells = await row.getByRole('cell').allInnerTexts();
      expect(cells.slice(2).every((c) => c.trim() !== ''), `${cells[0]} has every cell filled`).toBe(true);
    }
    const stocks = groups.filter({ hasText: /stocks/i }).first();
    expect(await stocks.getByRole('cell').nth(3).innerText()).toMatch(/%$/);
  });

  it('keeps the chart when one deposit dwarfs everything before it', async () => {
    await app.post('/entries', { kind: 'deposit', day: new Date().toISOString().slice(0, 10), ccy: 'TRY', amount: 1e9 });
    await open('/');
    await page.getByRole('radio', { name: '1Y' }).click().catch(() => {});
    await page.getByRole('img', { name: /What your money made/ }).waitFor();
    expect(await page.locator('svg[role=img] path[d*=NaN]').count()).toBe(0);
  });

  it('hides every amount with one click, on every page, and remembers it on this device', async () => {
    const amounts = async () => (await page.locator('body').innerText()).match(/[₺$€]\s?[0-9]|[0-9]{1,3}([.,][0-9]{3})+/g) ?? [];
    await open('/');
    await page.getByText('AAA').first().waitFor();
    expect((await amounts()).length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Hide amounts' }).click();
    await page.getByRole('row', { name: /AAA/ }).first().click();
    expect(await amounts()).toEqual([]);
    await page.getByRole('button', { name: 'Transactions' }).first().click();
    await page.getByRole('heading', { level: 1, name: 'Transactions' }).waitFor();
    expect(await amounts()).toEqual([]);
    await page.reload();
    await page.getByRole('heading', { level: 1, name: 'Transactions' }).waitFor();
    expect(await amounts()).toEqual([]);
    await page.getByRole('button', { name: 'Overview' }).first().click();
    await page.getByRole('button', { name: 'Show amounts' }).click();
    await expect.poll(async () => (await amounts()).length).toBeGreaterThan(0);
  });

  it('keeps each holding open until it is closed', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    const rows = page.locator('tr[aria-expanded]');
    await rows.first().waitFor();
    await rows.nth(0).click();
    await rows.nth(1).click();
    await expect.poll(() => page.locator('tr[aria-expanded="true"]').count()).toBe(2);
    await rows.nth(0).click();
    await expect.poll(() => page.locator('tr[aria-expanded="true"]').count()).toBe(1);
  });

  it('carries choices to another device', async () => {
    await page.goto(app.url);
    await page.getByRole('radio', { name: '$ USD' }).click();
    await page.getByRole('radio', { name: 'YTD' }).click();
    await page.getByRole('radio', { name: 'TR', exact: true }).click();
    await page.waitForTimeout(300);
    const phone = await browser.newPage();
    await phone.goto(app.url);
    await expect.poll(() => phone.evaluate('document.documentElement.lang')).toBe('tr');
    await expect.poll(() => phone.getByRole('radio', { name: /\$ USD/ }).getAttribute('aria-checked')).toBe('true');
    await phone.close();
  });

  it('names what moved over the period', async () => {
    await page.goto(`${app.url}/?sample&period=m`);
    await page.getByText('What moved').waitFor();
  });

  it('keeps a new order after a reload', async () => {
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Reorder' }).click();
    await page.getByRole('button', { name: /^Move .* down$/ }).first().click();
    await page.getByRole('button', { name: 'Done' }).click();
    const first = await page.locator('tbody tr').first().textContent();
    await page.reload();
    await page.locator('tbody tr').first().waitFor();
    expect(await page.locator('tbody tr').first().textContent()).toBe(first);
  });

  it('reads a tapped day on touch, and switches lines only from the list', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const touch = await context.newPage();
    await touch.goto(`${app.url}/?sample&lang=en`);
    const chart = touch.getByRole('img', { name: /What your money made/ });
    await chart.scrollIntoViewIfNeeded();
    const portfolio = touch.getByRole('button', { name: 'Turkish inflation' });
    const today = await portfolio.textContent();
    const onLine = await touch.evaluate<{ x: number; y: number }>(`(() => {
      const svg = document.querySelector('svg[role=img]');
      const line = svg.querySelector('path[stroke="transparent"]');
      const point = line.getPointAtLength(line.getTotalLength() * 0.6);
      const box = svg.getBoundingClientRect();
      return { x: box.x + point.x, y: box.y + point.y };
    })()`);
    await touch.touchscreen.tap(onLine.x, onLine.y);
    await expect.poll(() => portfolio.textContent()).not.toBe(today);
    expect(await portfolio.getAttribute('aria-pressed')).toBe('true');

    const gold = touch.getByRole('button', { name: 'Gold' });
    await gold.tap();
    await expect.poll(() => gold.getAttribute('aria-pressed')).toBe('true');
    expect(await touch.locator('svg[role=img] path[opacity]:not([opacity="1"])').count()).toBe(0);
    await context.close();
  });

  it('clears a suggested price when the new date has none', async () => {
    await open('/transactions');
    await openEntry();
    await entry().getByLabel('Type').selectOption('buy');
    await entry().getByPlaceholder('Ticker or name').fill('AAA');
    await page.getByRole('button', { name: /AAA/ }).first().click();
    const price = entry().getByLabel('Unit price');
    await expect.poll(() => price.inputValue()).not.toBe('');
    await entry().getByLabel('Date').fill('2020-01-06');
    await expect.poll(() => price.inputValue()).toBe('');
  });

  it('keeps Realized P&L on the page after selling everything', async () => {
    await app.post('/entries', { kind: 'sell', day: '2026-02-02', ccy: 'TRY', asset: FUND, qty: 100, price: 3, fee: 0, funding: 'external' });
    await open('/');
    await page.getByText('What you made or lost').waitFor();
    await page.getByRole('columnheader', { name: 'Sold for' }).waitFor();
    await page.getByRole('cell', { name: '2 Feb 2026' }).waitFor();
    await page.getByRole('cell', { name: /^₺3/ }).first().waitFor();
    expect(await page.locator('body').innerText()).not.toMatch(/\bsales?\b/i);
  });

  it('fits a phone on every page', async () => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const path of ['/', '/transactions']) {
      await open(path);
      expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
    }
  });
});

describe('what the app protects', () => {
  it('refuses a write from another site in the same browser', async () => {
    const other = await startApp();
    await page.goto(other.url);
    await page.evaluate(
      (url) => fetch(`${url}/api/v1/entries`, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ kind: 'deposit', day: '2026-02-02', ccy: 'TRY', amount: 1 }) }),
      app.url,
    );
    other.stop();
    expect(await app.entries()).toHaveLength(2);
  });

  it('keeps the sample page away from the real ledger', async () => {
    await page.goto(`${app.url}/transactions?sample`);
    await page.getByText('The sample portfolio has no transactions.').waitFor();
    expect(await page.locator('form').count()).toBe(0);
  });

  it('shows the sample portfolio through the real calculations', async () => {
    await page.goto(`${app.url}/?sample`);
    await page.getByText('Sample data').waitFor();
    await page.getByRole('cell', { name: /QQQM/ }).first().waitFor();
    await page.getByText(/İş Yatırım/).first().waitFor();
  });

  it('survives a stray address', async () => {
    const res = await fetch(`${app.url}//`);
    expect(res.status).toBeLessThan(500);
    expect(await app.entries()).toHaveLength(2);
  });
});
