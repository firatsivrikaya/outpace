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
    // The menu reaches it from any page.
    await page.getByRole('navigation').getByRole('button', { name: 'Overview' }).click();
    await page.getByRole('navigation').getByRole('button', { name: 'Investments' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/investments');
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  it('gives US stocks a column of their own on a wide screen, and puts them first on a phone', async () => {
    const top = async (name: string) => (await page.getByRole('region', { name }).boundingBox())!.y;
    await page.goto(`${app.url}/investments?sample&lang=en`);
    await page.getByRole('region', { name: 'US stocks' }).waitFor();
    expect(await top('US stocks')).toBe(await top('Gold'));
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
