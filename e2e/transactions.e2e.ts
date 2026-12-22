import { describe, expect, it } from 'vitest';
import { FUND, buyFund, open, entry, openEntry, app, page } from './harness.ts';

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

  it('sells what was held on the chosen day with Sell all, not what is held today', async () => {
    await app.post('/entries', buyFund(50, '2026-06-01'));
    await pick('sell');
    await entry().getByLabel('Date').fill('2026-03-02');
    await entry().getByRole('button', { name: 'Sell all' }).click();
    expect(await entry().getByLabel('Quantity').inputValue()).toBe('100');
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByRole('status').waitFor();
    expect((await app.holding(FUND))?.qty).toBe(50);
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

  it('takes back a removal with Undo, in its old place', async () => {
    await app.post('/entries', buyFund(7, '2026-02-02'));
    await open('/transactions');
    page.on('dialog', (d) => void d.accept());
    const rows = () => page.getByRole('row').allInnerTexts();
    await page.getByRole('row', { name: /7 ×/ }).waitFor();
    const before = await rows();
    await page.getByRole('row', { name: /7 ×/ }).getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('button', { name: 'Undo' }).waitFor();
    await expect.poll(() => page.getByText('2 entries').count()).toBe(1);
    expect(await app.entries()).toHaveLength(2);
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('3 entries').waitFor();
    expect(await rows()).toEqual(before);
    expect((await app.holding(FUND))?.qty).toBe(107);
  });

  it('finds entries by words and by type', async () => {
    await app.post('/entries', buyFund(7, '2026-02-02'));
    await open('/transactions');
    const rows = () => page.getByRole('row', { name: /2026/ }).count();
    await expect.poll(rows).toBe(3);
    await page.getByRole('searchbox').fill('aaa feb');
    await page.getByText('1 of 3 entries').waitFor();
    expect(await rows()).toBe(1);
    await page.getByRole('searchbox').fill('zzz');
    await page.getByText('No matching transactions.').waitFor();
    await page.getByRole('searchbox').fill('');
    await page.getByLabel('Type').selectOption('deposit');
    await page.getByText('1 of 3 entries').waitFor();
    expect(await page.getByRole('row', { name: /Deposit/ }).count()).toBe(1);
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

describe('US stocks without keys', () => {
  it('says so under the search, refuses wrong keys, and finds stocks once connected', async () => {
    await open('/transactions');
    await openEntry();
    await entry().getByPlaceholder('Ticker or name').fill('ZZZT');
    await entry().getByText('US stocks aren’t connected.').waitFor();
    expect(await entry().getByText('Made-up Test Company').count()).toBe(0);

    await entry().getByRole('button', { name: 'Connect US stocks' }).click();
    const panel = entry().getByRole('group', { name: 'Connect US stocks' });
    await panel.getByLabel('Key', { exact: true }).fill('WRONGKEY1');
    await panel.getByLabel('Secret').fill('madeUpSecret22');
    await panel.getByRole('button', { name: 'Connect' }).click();
    await panel.getByText('Alpaca did not accept those keys').waitFor();
    expect(await (await fetch(`${app.url}/api/v1/alpaca`)).json()).toEqual({ state: 'none', byHand: false });

    await panel.getByLabel('Key', { exact: true }).fill('GOODKEY1');
    await panel.getByRole('button', { name: 'Connect' }).click();
    await entry().getByText('Made-up Test Company').waitFor();
    expect(await entry().getByText('US stocks aren’t connected.').count()).toBe(0);

    await page.reload();
    await openEntry();
    await entry().getByPlaceholder('Ticker or name').waitFor();
    expect(await entry().getByText('US stocks aren’t connected.').count()).toBe(0);
  });
});
