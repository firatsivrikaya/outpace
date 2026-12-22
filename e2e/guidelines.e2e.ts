import { describe, expect, it } from 'vitest';
import { app, buyFund, entry, open, openBalance, openEntry, openFund, page } from './harness.ts';

const tab = (name: string) => page.getByRole('navigation').getByRole('link', { name });
const question = () => page.getByRole('alertdialog', { name: 'You haven’t saved what you typed.' });
const at = () => page.evaluate<string>('location.pathname + location.search');

describe('something typed and not saved', () => {
  it('is asked about before the page changes, and stays when wanted', async () => {
    await open('/transactions');
    await openEntry();
    await entry().getByLabel('Quantity').fill('5');
    await tab('Overview').click();
    await question().waitFor();
    expect(await at()).toContain('/transactions');
    await question().getByRole('button', { name: 'Keep editing' }).click();
    expect(await question().count()).toBe(0);
    expect(await entry().getByLabel('Quantity').inputValue()).toBe('5');
    await tab('Overview').click();
    await question().getByRole('button', { name: 'Leave without saving' }).click();
    await expect.poll(at).toMatch(/^\/\?/);
    expect(await app.entries()).toHaveLength(2);
    // Nothing is left to ask about.
    await tab('Settings').click();
    await expect.poll(at).toContain('/settings');
  });

  it('is asked about on Back, on another form and on another entry', async () => {
    await open('/');
    await tab('Transactions').click();
    await openEntry();
    await entry().getByLabel('Quantity').fill('5');
    await page.goBack();
    await question().waitFor();
    expect(await at()).toContain('/transactions');
    await question().getByRole('button', { name: 'Keep editing' }).click();
    await openBalance();
    await question().getByRole('button', { name: 'Keep editing' }).click();
    await page.getByRole('row', { name: /Deposit/ }).getByRole('button', { name: 'Edit' }).click();
    await question().getByRole('button', { name: 'Leave without saving' }).click();
    await page.getByText('Edit transaction').waitFor();
    expect(await entry().getByLabel('Amount').inputValue()).toBe('250000');
    await tab('Overview').click();
    await expect.poll(at).toMatch(/^\/\?/);
  });

  it('has the browser ask before the tab closes, and only then', async () => {
    let asked = 0;
    page.on('dialog', (d) => {
      asked += d.type() === 'beforeunload' ? 1 : 0;
      void d.accept();
    });
    await open('/settings');
    await page.reload();
    expect(asked).toBe(0);
    await page.getByLabel('One class (%)').fill('55');
    await page.reload();
    expect(asked).toBe(1);
  });

  it('is not asked about once saved', async () => {
    await open('/settings');
    await page.getByLabel('One class (%)').fill('55');
    const limits = page.getByRole('region', { name: 'Warning limits' });
    await limits.getByRole('button', { name: 'Save' }).click();
    await limits.getByText('Saved.').waitFor();
    await tab('Overview').click();
    await page.getByRole('row', { name: /AAA/ }).first().waitFor();
    expect(await question().count()).toBe(0);
  });
});

describe('a field that is wrong', () => {
  const said = async (name: string, message: string) => {
    const field = page.locator(`form [name="${name}"], [role=group] [name="${name}"]`).first();
    const id = await field.getAttribute('aria-describedby');
    expect(await field.getAttribute('aria-invalid')).toBe('true');
    const text = page.locator(`[id="${id}"]`);
    expect(await text.innerText()).toContain(message);
    const [a, b] = [(await field.boundingBox())!, (await text.boundingBox())!];
    expect(b.y - (a.y + a.height)).toBeLessThan(12);
    expect(await page.evaluate('document.activeElement.getAttribute("name")')).toBe(name);
  };

  it('says so under itself, in every form', async () => {
    await open('/transactions');
    await openEntry();
    await entry().getByRole('button', { name: 'Save' }).click();
    await said('asset', 'Choose an asset from the list.');
    await entry().getByLabel('Type').selectOption('deposit');
    await entry().getByRole('button', { name: 'Save' }).click();
    await said('amount', 'Enter a number');
    await openBalance();
    await entry().getByRole('button', { name: 'Set balance' }).click();
    await said('what', 'Choose cash or a fund.');
    await entry().getByLabel('Asset').selectOption('new');
    await entry().getByRole('button', { name: 'Set balance' }).click();
    await said('code', 'three letters or digits');
    await open('/settings');
    await page.getByLabel('Gold (%)').fill('lots');
    await page.getByRole('region', { name: 'Target allocation' }).getByRole('button', { name: 'Save' }).click();
    await said('gold', 'Enter a number');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await said('key-id', 'Paste this key too.');
  });

  it('says so in the update panel too', async () => {
    await openFund();
    await page.locator('td form').getByRole('button', { name: 'Save' }).click();
    await said('value', 'Enter a number');
  });
});

describe('the address', () => {
  it('keeps the search, the type and the opened holdings through a reload', async () => {
    await open('/transactions');
    await page.getByRole('searchbox').fill('aaa');
    await page.getByLabel('Type').selectOption('buy');
    await page.getByText('1 of 2 entries').waitFor();
    expect(await at()).toMatch(/q=aaa&type=buy/);
    await page.reload();
    await page.getByText('1 of 2 entries').waitFor();
    expect(await page.getByRole('searchbox').inputValue()).toBe('aaa');
    await tab('Overview').click();
    expect(await at()).not.toContain('q=aaa');
    await page.getByRole('row', { name: /AAA/ }).first().click();
    await expect.poll(at).toContain('open=TEFAS');
    await page.reload();
    await page.getByRole('heading', { name: 'Trade history' }).waitFor();
  });
});

describe('a very long list', () => {
  it('is drawn as it is read, and still reaches the row an edit came from', async () => {
    for (let i = 0; i < 130; i++) {
      await app.post('/entries', { kind: 'deposit', day: `2026-0${1 + (i % 8)}-1${i % 10}`, ccy: 'TRY', amount: 1000 + i });
    }
    await open('/transactions');
    await page.getByText('132 entries').waitFor();
    const rows = () => page.locator('[data-entry]').count();
    expect(await rows()).toBeLessThanOrEqual(100);
    await page.evaluate('scrollTo(0, document.body.scrollHeight)');
    await expect.poll(async () => {
      await page.evaluate('scrollTo(0, document.body.scrollHeight)');
      return rows();
    }).toBe(132);
    const last = page.locator('[data-entry]').last();
    const id = await last.getAttribute('data-entry');
    await last.getByRole('button', { name: 'Edit' }).click();
    await entry().getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(() => page.evaluate('document.activeElement.closest("[data-entry]")?.getAttribute("data-entry")')).toBe(id);
  });
});

describe('for a keyboard and a screen reader', () => {
  it('opens a holding with its own button, and has one h1 and no skipped heading on each page', async () => {
    await app.post('/entries', buyFund(5, '2026-02-02'));
    for (const path of ['/', '/transactions', '/investments', '/settings']) {
      await open(path);
      const levels = await page.evaluate<number[]>('[...document.querySelectorAll("h1,h2,h3")].map((h) => Number(h.tagName[1]))');
      expect(levels.filter((n) => n === 1), path).toHaveLength(1);
      expect(levels.every((n, i) => i === 0 || n <= levels[i - 1] + 1), path).toBe(true);
    }
    await open('/');
    const holding = page.getByRole('button', { name: 'AAA', exact: true });
    await holding.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Trade history' }).waitFor();
    expect(await holding.getAttribute('aria-expanded')).toBe('true');
  });

  it('fits every page and its tables on a 360px phone, reordering included, and with large text at 320px', async () => {
    await app.post('/entries', { ...buyFund(5, '2026-03-02'), kind: 'sell' });
    await fetch(`${app.url}/api/v1/targets`, { method: 'PUT', body: JSON.stringify({ gold: 0.4, fund: 0.6 }) });
    const over = () => page.evaluate<number>('Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("[data-slot=table-container]")].map((t) => t.scrollWidth - t.clientWidth))');
    await page.setViewportSize({ width: 360, height: 800 });
    for (const lang of ['en', 'tr']) {
      for (const path of ['/', '/?sample', '/transactions', '/investments', '/settings']) {
        await page.goto(`${app.url}${path}${path.includes('?') ? '&' : '?'}lang=${lang}`);
        await page.getByRole('heading').nth(1).waitFor();
        expect(await over(), `${path} ${lang}`).toBeLessThanOrEqual(1);
        if (path.startsWith('/?') || path === '/') {
          await page.getByRole('button', { name: lang === 'tr' ? 'Sırala' : 'Reorder', exact: true }).first().click();
          expect(await over(), `reordering ${path} ${lang}`).toBeLessThanOrEqual(1);
        }
      }
    }
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`${app.url}/settings?lang=en`);
    await page.addStyleTag({ content: 'html { font-size: 20px }' });
    expect(await over()).toBeLessThanOrEqual(1);
    expect(await page.getByRole('button', { name: 'Theme' }).evaluate((el) => (el as unknown as { getBoundingClientRect(): { right: number } }).getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  });
});
