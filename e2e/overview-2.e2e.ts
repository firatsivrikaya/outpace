import { describe, expect, it } from 'vitest';
import { FUND, open, entry, openEntry, browser, app, page } from './harness.ts';

describe('the overview', () => {
  it('sets a target allocation and says what to buy and sell', async () => {
    const form = () => page.getByRole('region', { name: 'Target allocation' });
    const save = () => form().getByRole('button', { name: 'Save' }).click();
    const tab = (name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
    await open('/settings');
    await page.getByLabel('TEFAS funds (%)').fill('40');
    await save();
    await page.getByText(/must add up to 100/).waitFor();
    await page.getByLabel('Gold (%)').fill('60');
    await save();
    await form().getByText('Saved.').waitFor();
    await tab('Overview');
    const gold = page.getByRole('row', { name: /^Gold/ });
    await gold.getByText(/Buy/).waitFor();
    await tab('Settings');
    await page.getByLabel('TEFAS funds (%)').fill('');
    await page.getByLabel('Gold (%)').fill('');
    await save();
    await form().getByText('Saved.').waitFor();
    await tab('Overview');
    await page.getByRole('row', { name: /AAA/ }).first().waitFor();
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
});
