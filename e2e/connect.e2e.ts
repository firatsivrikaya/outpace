import { describe, expect, it } from 'vitest';
import { app, browser, open, page } from './harness.ts';

const MISSING = 'The S&P 500 and Nasdaq 100 are missing because US stocks aren’t connected.';

describe('the ranked list without Alpaca keys', () => {
  it('says why the US indices are missing, and shows them once connected', async () => {
    await open('/');
    await page.getByText(MISSING).waitFor();
    expect(await page.getByRole('row', { name: /^S&P 500/ }).count()).toBe(0);
    await page.getByRole('button', { name: 'Connect US stocks' }).click();
    const panel = page.getByRole('group', { name: 'Connect US stocks' });
    await panel.getByLabel('Key', { exact: true }).fill('GOODKEY1');
    await panel.getByLabel('Secret').fill('madeUpSecret22');
    await panel.getByRole('button', { name: 'Connect' }).click();
    await page.getByText('Connected. They show here once their prices arrive.').waitFor();
    await page.getByRole('row', { name: /^S&P 500/ }).waitFor();
    await page.getByRole('row', { name: /^Nasdaq 100/ }).waitFor();
    expect(await page.getByText('Connected. They show').count()).toBe(0);
    await page.reload();
    await page.getByRole('row', { name: /^S&P 500/ }).waitFor();
    expect(await page.getByText(MISSING).count()).toBe(0);
  });

  it('says nothing on the sample portfolio, which has them', async () => {
    await page.goto(`${app.url}/?sample&lang=en`);
    await page.getByRole('row', { name: /^S&P 500/ }).waitFor();
    expect(await page.getByText(MISSING).count()).toBe(0);
  });
});

describe('the sample portfolio on a small screen', () => {
  it.each(['en', 'tr'])('fits a 360px touch screen in %s', async (lang) => {
    const phone = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
    try {
      for (const path of ['/', '/investments', '/transactions', '/settings']) {
        await phone.goto(`${app.url}${path}?sample&lang=${lang}`);
        await phone.getByRole('link', { name: lang === 'tr' ? /Örnekten çık/ : /Leave the sample/ }).waitFor();
        expect(await phone.evaluate<number>('document.documentElement.scrollWidth'), path).toBe(360);
      }
    } finally {
      await phone.close();
    }
  });

  it.each(['en', 'tr'])('fits a tablet, where the menu moves to the top, in %s', async (lang) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto(`${app.url}/?sample&lang=${lang}`);
    await page.getByRole('row', { name: /^S&P 500/ }).waitFor();
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBe(768);
  });
});
