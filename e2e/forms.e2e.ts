import { describe, expect, it } from 'vitest';
import { FUND, open, balance, openBalance, openFund, app, page } from './harness.ts';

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
