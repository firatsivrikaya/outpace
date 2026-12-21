import { describe, expect, it } from 'vitest';
import { app, page } from './harness.ts';

describe('the investments page', () => {
  it('lists every holding by class, cycles what they show on a tap, and remembers it', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app.url}/investments?lang=en`);
    const switcher = page.getByRole('button', { name: /^Showing (Daily|Weekly|Total|Qty)\./ });
    await expect.poll(() => switcher.innerText()).toBe('Daily');
    const view = (await (await fetch(`${app.url}/api/v1/view`)).json()) as { holdings: { cls: string }[] };
    expect(await page.getByRole('listitem').count()).toBe(view.holdings.length);
    expect(await page.getByRole('region').count()).toBe(new Set(view.holdings.map((h) => h.cls)).size);
    for (const next of ['Weekly', 'Total', 'Qty', 'Daily']) {
      await page.getByRole('listitem').first().getByRole('button').click();
      await expect.poll(() => switcher.innerText()).toBe(next);
    }
    // The label stays put whatever it shows, so taps in one place keep moving it on.
    const spots = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const box = (await switcher.boundingBox())!;
      spots.add(`${Math.round(box.x)},${Math.round(box.width)}`);
      await switcher.click();
    }
    expect(spots.size).toBe(1);
    await switcher.click();
    await page.reload();
    await expect.poll(() => switcher.innerText()).toBe('Weekly');
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBe(390);
    // Each class is a card of its own, and their order can be changed and is remembered.
    const names = () => page.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    const before = await names();
    await page.getByRole('button', { name: 'Reorder' }).click();
    await page.getByRole('button', { name: `Move ${before[1]} up` }).click();
    await expect.poll(names).toEqual([before[1], before[0], ...before.slice(2)]);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.reload();
    await expect.poll(names).toEqual([before[1], before[0], ...before.slice(2)]);
    // A tap on a card's band folds it down to that band, and that is remembered.
    const top = page.getByRole('region', { name: before[1]! });
    const rows = await top.getByRole('listitem').count();
    await top.getByRole('button', { name: before[1]!, expanded: true }).click();
    await expect.poll(() => top.getByRole('listitem').count()).toBe(0);
    await page.reload();
    await top.getByRole('button', { name: before[1]!, expanded: false }).click();
    await expect.poll(() => top.getByRole('listitem').count()).toBe(rows);
    // A drag by the header is saved too.
    const first = (await page.getByRole('region', { name: before[1]! }).boundingBox())!;
    const second = (await page.getByRole('region', { name: before[0]! }).boundingBox())!;
    await page.mouse.move(first.x + 60, first.y + 20);
    await page.mouse.down();
    await page.mouse.move(second.x + 60, second.y + 20, { steps: 10 });
    await page.mouse.up();
    await expect.poll(names).toEqual(before);
    await page.reload();
    await expect.poll(names).toEqual(before);
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBe(390);
    // The menu reaches it from any page.
    await page.getByRole('navigation').getByRole('button', { name: 'Overview' }).click();
    await page.getByRole('navigation').getByRole('button', { name: 'Investments' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/investments');
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  it('keeps a new order when the page is left and opened again straight away', async () => {
    await page.goto(`${app.url}/investments?lang=en`);
    await page.getByRole('region').first().waitFor();
    const names = () => page.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    const [first, second] = await names();
    await page.getByRole('button', { name: 'Reorder' }).click();
    await page.getByRole('button', { name: `Move ${second} up` }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    const nav = page.getByRole('navigation');
    await nav.getByRole('button', { name: 'Overview' }).click();
    await nav.getByRole('button', { name: 'Investments' }).click();
    await page.getByRole('region').first().waitFor();
    expect(await names()).toEqual([second, first]);
    // Folding a card saves the order with it, which must be the new one.
    await page.getByRole('region', { name: second! }).getByRole('button', { name: second!, expanded: true }).click();
    const saved = async () => ((await (await fetch(`${app.url}/api/v1/view`)).json()) as { order: { sections: string[]; folded: string[] } }).order;
    await expect.poll(async () => (await saved()).folded.length).toBe(1);
    expect((await saved()).sections[0]).toBe((await saved()).folded[0]);
  });

  it('goes back to the saved order when a new one can\'t be saved', async () => {
    await page.goto(`${app.url}/investments?lang=en`);
    await page.getByRole('region').first().waitFor();
    const names = () => page.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    const before = await names();
    let refused = 0;
    await page.route('**/api/v1/order', (route) => {
      refused++;
      return route.abort();
    });
    await page.getByRole('button', { name: 'Reorder' }).click();
    await page.getByRole('button', { name: `Move ${before[1]} up` }).click();
    await expect.poll(() => refused).toBe(1);
    await expect.poll(names).toEqual(before);
  });

  it('gives every class a card of its own, in two columns on a wide screen, with US stocks first', async () => {
    const box = async (name: string) => (await page.getByRole('region', { name }).boundingBox())!;
    const top = async (name: string) => (await box(name)).y;
    await page.goto(`${app.url}/investments?sample&lang=en`);
    await page.getByRole('region', { name: 'US stocks' }).waitFor();
    const names = await page.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    expect(names[0]).toBe('US stocks');
    expect(names).toEqual(expect.arrayContaining(['Gold', 'Crypto', 'BIST']));
    expect(await page.locator('[data-slot=card]').count()).toBe(names.length);
    // A card dragged by its header takes the place of the card it's dropped on, with no mode to turn on first.
    const order = () => page.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    const drag = async (from: string, to: string) => {
      const a = await box(from);
      const b = await box(to);
      await page.mouse.move(a.x + 80, a.y + 24);
      await page.mouse.down();
      await page.mouse.move(b.x + 80, b.y + 24, { steps: 12 });
      await page.mouse.up();
    };
    // One drag can pass over several cards, and the card follows to each before it's let go.
    const crypto = await box('Crypto');
    await page.mouse.move(crypto.x + 80, crypto.y + 24);
    await page.mouse.down();
    for (const stop of ['BIST', 'Gold', 'US stocks']) {
      const b = await box(stop);
      await page.mouse.move(b.x + 80, b.y + 24, { steps: 10 });
      await expect.poll(async () => (await order()).indexOf('Crypto')).toBeLessThan(names.indexOf('Crypto'));
    }
    await expect.poll(order).toEqual(['Crypto', ...names.filter((n) => n !== 'Crypto')]);
    await page.mouse.up();
    await expect.poll(order).toEqual(['Crypto', ...names.filter((n) => n !== 'Crypto')]);
    await drag('US stocks', 'Crypto');
    await expect.poll(order).toEqual(['US stocks', 'Crypto', ...names.filter((n) => n !== 'US stocks' && n !== 'Crypto')]);
    // Neither drag folded a card: a drag ends in a click on the band, which is left alone.
    expect(await page.getByRole('region').getByRole('button', { expanded: false }).count()).toBe(0);
    // A click anywhere on the band folds it, and the band keeps the class's value.
    const gold = page.getByRole('region', { name: 'Gold' });
    await gold.getByText('of portfolio').click();
    await expect.poll(() => gold.getByRole('listitem').count()).toBe(0);
    await gold.getByText(/^₺[\d,]+$/).waitFor();
    await gold.getByRole('button', { name: 'Gold' }).press('Enter');
    await expect.poll(() => gold.getByRole('listitem').count()).toBeGreaterThan(0);
    const lefts = new Set(await Promise.all(names.map(async (n) => Math.round((await box(n!)).x))));
    expect(lefts.size).toBe(2);
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBe(1280);
    // A tap on the total switches the currency, and back.
    await page.getByRole('button', { name: 'Showing TRY. Tap for USD' }).click();
    await page.getByRole('region', { name: 'US stocks' }).getByText(/^\$[\d,]+$/).first().waitFor();
    await page.getByRole('button', { name: 'Showing USD. Tap for TRY' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await top('US stocks')).toBeLessThan(await top('Gold'));
    await page.setViewportSize({ width: 1280, height: 800 });
  });
});
