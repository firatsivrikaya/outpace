import { describe, expect, it } from 'vitest';
import { FUND, open, entry, openEntry, browser, app, page } from './harness.ts';

describe('the overview', () => {
  it('hides every amount with one click from any page, and remembers it on this device', async () => {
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
    await page.getByRole('button', { name: 'Show amounts' }).click();
    await expect.poll(async () => (await amounts()).length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Investments' }).first().click();
    await page.getByRole('button', { name: 'Hide amounts' }).click();
    await expect.poll(amounts).toEqual([]);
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

    const gold = touch.getByRole('button', { name: 'BIST 100' });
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
