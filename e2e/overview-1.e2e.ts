import { describe, expect, it } from 'vitest';
import { app, page } from './harness.ts';

describe('the overview', () => {
  it('follows the currency switch, and remembers choices after a reload', async () => {
    await page.goto(app.url);
    await page.getByRole('radio', { name: /USD/ }).click();
    await page.getByRole('radio', { name: 'YTD' }).click();
    await page.getByText('US inflation').waitFor();
    await page.reload();
    await page.getByText('US inflation').waitFor();
    expect(await page.getByRole('radio', { name: 'YTD' }).getAttribute('aria-checked')).toBe('true');
  });

  it('draws the chart, reads a day with the keyboard, and hides it on Today', async () => {
    await page.goto(app.url);
    const chart = page.getByRole('img', { name: /What your money made/ });
    await chart.waitFor();
    await chart.focus();
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('radio', { name: 'Today' }).click();
    await chart.waitFor({ state: 'detached' });
  });

  it('shows the money put in, so value minus it is the gain', async () => {
    await page.goto(app.url);
    await page.getByText(/Money put in ₺250,200/).waitFor();
  });

  it('starts the phone chart simple, and turns a line on with its name', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app.url}/?sample`);
    const bist = page.getByRole('button', { name: 'BIST 100' });
    await bist.waitFor();
    expect(await bist.getAttribute('aria-pressed')).toBe('false');
    await bist.click();
    expect(await bist.getAttribute('aria-pressed')).toBe('true');
  });

  it('reads any day in the list beside the chart, with the keyboard', async () => {
    await page.goto(`${app.url}/?sample`);
    const chart = page.getByRole('img', { name: /What your money made/ });
    await chart.waitFor();
    const portfolio = page.getByRole('button', { name: 'Turkish inflation' });
    const today = await portfolio.textContent();
    await chart.focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('ArrowLeft');
    }
    await expect.poll(() => portfolio.textContent()).not.toBe(today);
  });

  it('shows a value only for lines that are on', async () => {
    await page.goto(`${app.url}/?sample`);
    const bist = page.getByRole('button', { name: 'BIST 100' });
    await bist.waitFor();
    expect(await bist.textContent()).toBe('BIST 100');
    await bist.click();
    expect(await bist.getAttribute('aria-pressed')).toBe('true');
    expect(await bist.textContent()).toMatch(/BIST 100.*₺/);
  });

  it('turns a line off by clicking it, and remembers', async () => {
    await page.goto(`${app.url}/?sample`);
    const nasdaq = page.getByRole('button', { name: 'Nasdaq 100' });
    await nasdaq.waitFor();
    expect(await nasdaq.getAttribute('aria-pressed')).toBe('true');
    await nasdaq.click();
    await page.reload();
    await nasdaq.waitFor();
    expect(await nasdaq.getAttribute('aria-pressed')).toBe('false');
  });

  it('says when too much is in one place, and lets the limit change', async () => {
    await page.goto(app.url);
    await page.getByText(/of your money is in lira/).waitFor();
    await page.getByRole('navigation').getByRole('button', { name: 'Settings' }).click();
    const form = page.getByRole('region', { name: 'Warning limits' });
    await page.getByLabel('One currency (%)').fill('100');
    await page.getByLabel('One class (%)').fill('100');
    await page.getByLabel('One holding (%)').fill('100');
    await form.getByRole('button', { name: 'Save' }).click();
    await form.getByRole('status').waitFor();
    await page.getByRole('navigation').getByRole('button', { name: 'Overview' }).click();
    await page.getByRole('row', { name: /AAA/ }).first().waitFor();
    await expect.poll(() => page.getByText(/of your money is in lira/).count()).toBe(0);
  });

  it('says which version it is in Settings', async () => {
    await page.goto(`${app.url}/settings`);
    await page.getByText(/^Version \d+\.\d+\.\d+/).waitFor();
    // Only a downloaded copy can start itself at login, so one run from the code offers no switch.
    expect(await page.getByText('Start when the computer starts').count()).toBe(0);
  });
});
