import { describe, expect, it } from 'vitest';
import { open, app, page } from './harness.ts';

describe('the overview', () => {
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

  it('starts the chart with inflation and every option the race says beat you', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('radio', { name: 'Since purchase' }).click();
    const race = page.getByRole('table').filter({ hasText: 'You’d have' });
    const names = (await race.getByRole('row').allInnerTexts()).slice(1).map((r) => r.split('\t')[0].trim());
    const ahead = names.slice(0, names.indexOf('Your portfolio'));
    const legend = page.locator('section', { hasText: 'The heavy line' });
    const on = (await legend.locator('button[aria-pressed=true]').allInnerTexts()).map((t) => t.split('\n')[0].trim());
    expect(on.sort()).toEqual(['Your portfolio', 'Turkish inflation', ...ahead].sort());
  });

  it('names the race’s period, and leaves it out on Today', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('radio', { name: '1M' }).click();
    await page.getByRole('heading', { name: 'If a month ago your money had gone into' }).waitFor();
    await page.getByRole('radio', { name: 'Today' }).click();
    await expect.poll(() => page.getByRole('table').filter({ hasText: 'You’d have' }).count()).toBe(0);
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
    await page.getByRole('radio', { name: 'Today' }).click();
    await expect.poll(() => page.getByText('After inflation', { exact: true }).count()).toBe(0);
    await page.getByRole('radio', { name: '1W' }).click();
    await race.waitFor();
    expect(await race.getByText('Turkish inflation').count()).toBe(0);
    expect(await page.getByText('After inflation', { exact: true }).count()).toBe(0);
    await page.getByRole('radio', { name: '1M' }).click();
    await race.getByText('Turkish inflation').waitFor();
    await page.getByText('After inflation', { exact: true }).first().waitFor();
  });

  it('says by the total how many held prices are old, matching the warning', async () => {
    await page.goto(`${app.url}/?sample=behind&lang=en`);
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
    await page.getByRole('button', { name: 'BIST 100', pressed: false }).hover();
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
});
