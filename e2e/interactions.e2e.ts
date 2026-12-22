import { describe, expect, it } from 'vitest';
import { app, buyFund, entry, open, openBalance, openEntry, openFund, page } from './harness.ts';

const focused = () => page.evaluate<string>('(document.activeElement?.getAttribute("aria-label") || document.activeElement?.getAttribute("name") || document.activeElement?.textContent || "").trim()');
const asset = () => entry().getByRole('combobox', { name: 'Asset' });
const row = (name: RegExp) => page.getByRole('row', { name });

describe('the asset search', () => {
  it('is picked from with the keyboard alone', async () => {
    await open('/transactions');
    await openEntry();
    await asset().fill('gold');
    await entry().getByRole('option', { name: /XAUUSD/, selected: true }).waitFor();
    await page.keyboard.press('ArrowDown');
    await entry().getByRole('option', { name: /ATA/, selected: true }).waitFor();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await entry().getByRole('option', { name: /BIST stock/, selected: true }).waitFor();
    await page.keyboard.press('Enter');
    expect(await asset().inputValue()).toBe('GOLD · BIST stock');
    expect(await app.entries()).toHaveLength(2);
    // Typing over a picked asset searches again, with the first letter kept.
    await asset().focus();
    await page.keyboard.type('aaa');
    await entry().getByRole('option', { name: /AAA/ }).first().waitFor();
    expect(await asset().inputValue()).toBe('aaa');
  });

  it('closes on Escape and on a click elsewhere, and says when nothing matches', async () => {
    await open('/transactions');
    await openEntry();
    await asset().fill('gold');
    await entry().getByRole('listbox').waitFor();
    await page.keyboard.press('Escape');
    expect(await entry().getByRole('listbox').count()).toBe(0);
    await page.keyboard.press('ArrowDown');
    await entry().getByRole('listbox').waitFor();
    await entry().getByLabel('Quantity').click();
    expect(await entry().getByRole('listbox').count()).toBe(0);
    await asset().fill('no such thing');
    await entry().getByText('Nothing found for “no such thing”.').waitFor();
  });
});

describe('a form that can’t be saved yet', () => {
  it('says what is missing and goes to it', async () => {
    await open('/transactions');
    await openEntry();
    await entry().getByLabel('Quantity').fill('5');
    await entry().getByLabel('Unit price').fill('two');
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByText('Choose an asset from the list.').waitFor();
    expect(await focused()).toBe('asset');
    await page.keyboard.type('aaa');
    await entry().getByRole('option', { name: /AAA/ }).first().waitFor();
    await page.keyboard.press('Enter');
    expect(await entry().getByText('Choose an asset from the list.').count()).toBe(0);
    await entry().getByLabel('Unit price').fill('two');
    await entry().getByRole('button', { name: 'Save' }).click();
    await entry().getByText('That isn\'t a number.').waitFor();
    expect(await focused()).toBe('price');
    expect(await app.entries()).toHaveLength(2);
  });

  it('shows typed values as values, not as placeholders', async () => {
    await open('/transactions');
    await openEntry();
    const color = (of: string) => page.evaluate<string>(`getComputedStyle(${of}).color`);
    expect(await color('document.querySelector("form [name=qty]")')).toBe(await color('document.body'));
  });
});

describe('a long list of entries', () => {
  const fill = async () => {
    for (let i = 1; i <= 28; i++) {
      await app.post('/entries', buyFund(i + 0.5, `2026-02-${String(i).padStart(2, '0')}`));
    }
    await open('/transactions');
    await row(/ 1\.5 ×/).waitFor();
  };
  const inView = (name: RegExp) => row(name).evaluate((el) => {
    const { top, bottom } = (el as unknown as { getBoundingClientRect(): { top: number; bottom: number } }).getBoundingClientRect();
    return top > 0 && bottom < 900;
  });

  it('returns to the row an edit came from, saved or cancelled', async () => {
    await fill();
    await row(/ 3\.5 ×/).getByRole('button', { name: 'Edit' }).click();
    await page.getByText('Edit transaction').waitFor();
    await entry().getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(() => inView(/ 3\.5 ×/)).toBe(true);
    expect(await focused()).toBe('Edit');
    await row(/ 3\.5 ×/).getByRole('button', { name: 'Edit' }).click();
    await entry().getByLabel('Quantity').fill('77');
    await entry().getByRole('button', { name: 'Save' }).click();
    await page.getByText('Changes saved.').waitFor();
    await expect.poll(() => inView(/ 77 ×/)).toBe(true);
    expect(await page.locator('form').count()).toBe(0);
  });

  it('keeps an Undo for every removal, and says a refusal on the row itself', async () => {
    await fill();
    await row(/ 3\.5 ×/).getByRole('button', { name: 'Remove' }).click();
    await row(/ 5\.5 ×/).getByRole('button', { name: 'Remove' }).click();
    await page.getByText('28 entries').waitFor();
    expect(await page.getByRole('button', { name: 'Undo' }).count()).toBe(2);
    await row(/ 3\.5 ×/).getByRole('button', { name: 'Undo' }).click();
    await page.getByText('29 entries').waitFor();
    await expect.poll(focused).toBe('Edit');
    expect(await page.getByRole('button', { name: 'Undo' }).count()).toBe(1);
    // Everything held is sold, so no buy can go.
    const held = (await app.holding('TEFAS:AAA'))!.qty;
    await app.post('/entries', { ...buyFund(held, '2026-03-02'), kind: 'sell' });
    await row(/ 2\.5 ×/).getByRole('button', { name: 'Remove' }).click();
    const refusal = page.getByRole('alert').filter({ hasText: 'too little' });
    await refusal.waitFor();
    const box = (await refusal.boundingBox())!;
    const from = (await row(/ 2\.5 ×/).boundingBox())!;
    expect(box.y - (from.y + from.height)).toBeLessThan(20);
  });

  it('offers a way out of a search that finds nothing', async () => {
    await open('/transactions');
    await page.getByRole('searchbox').fill('zzz');
    await page.getByRole('button', { name: 'Clear search' }).click();
    await page.getByText('2 entries').waitFor();
    expect(await page.getByRole('searchbox').inputValue()).toBe('');
  });
});

describe('moving around', () => {
  it('has pages that are links, each with its own title', async () => {
    await open('/');
    const nav = page.getByRole('navigation');
    expect(await nav.getByRole('link', { name: 'Settings' }).getAttribute('href')).toMatch(/^\/settings/);
    for (const name of ['Transactions', 'Investments', 'Settings', 'Overview']) {
      await nav.getByRole('link', { name }).click();
      await expect.poll(() => page.title()).toBe(`Outpace · ${name}`);
      expect(await nav.getByRole('link', { name }).getAttribute('aria-current')).toBe('page');
    }
  });

  it('gives the focus back when the update panel closes', async () => {
    await openFund();
    await page.keyboard.press('Escape');
    await expect.poll(focused).toBe('Update');
    await page.getByRole('button', { name: 'Update' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(focused).toBe('Update');
  });

  it('takes back “Saved.” once a setting is changed again', async () => {
    await open('/settings');
    const limits = page.getByRole('region', { name: 'Warning limits' });
    await limits.getByRole('button', { name: 'Save' }).click();
    await limits.getByText('Saved.').waitFor();
    await limits.getByLabel('One class (%)').fill('55');
    expect(await limits.getByText('Saved.').count()).toBe(0);
  });

  it('sets a balance from the keyboard', async () => {
    await open('/transactions');
    await openBalance();
    await entry().getByLabel('Asset').selectOption('TRY');
    await entry().getByLabel('You hold').fill('5000');
    await page.keyboard.press('Enter');
    await entry().getByText('Balance set.').waitFor();
  });
});
