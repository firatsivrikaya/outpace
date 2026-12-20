import { describe, expect, inject, it } from 'vitest';
import { app, page } from './harness.ts';
import { startApp } from './app.ts';

describe('what the app protects', () => {
  it('refuses a write from another site in the same browser', async () => {
    const other = await startApp(inject('web'));
    await page.goto(other.url);
    await page.evaluate(
      (url) => fetch(`${url}/api/v1/entries`, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ kind: 'deposit', day: '2026-02-02', ccy: 'TRY', amount: 1 }) }),
      app.url,
    );
    other.stop();
    expect(await app.entries()).toHaveLength(2);
  });

  it('keeps the sample page away from the real ledger', async () => {
    await page.goto(`${app.url}/transactions?sample`);
    await page.getByText('The sample portfolio has no transactions.').waitFor();
    expect(await page.locator('form').count()).toBe(0);
  });

  it('shows the sample portfolio through the real calculations', async () => {
    await page.goto(`${app.url}/?sample`);
    await page.getByText('Sample data').waitFor();
    await page.getByRole('cell', { name: /QQQM/ }).first().waitFor();
    expect(await page.getByRole('alert').filter({ hasText: /not answering|prices are from/ }).count()).toBe(0);
    await page.goto(`${app.url}/?sample=behind`);
    await page.getByText(/İş Yatırım/).first().waitFor();
  });

  it('survives a stray address', async () => {
    const res = await fetch(`${app.url}//`);
    expect(res.status).toBeLessThan(500);
    expect(await app.entries()).toHaveLength(2);
  });
});
