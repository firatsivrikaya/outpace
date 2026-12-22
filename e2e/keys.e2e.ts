import { describe, expect, inject, it } from 'vitest';
import { startApp } from './app.ts';
import { app, open, page } from './harness.ts';

const panel = () => page.getByRole('region', { name: 'Alpaca keys' });
const openKeys = () => page.getByRole('navigation').getByRole('button', { name: 'Settings' }).click();
const enter = async (id: string, go: string) => {
  await panel().getByLabel('Key', { exact: true }).fill(id);
  await panel().getByLabel('Secret').fill('madeUpSecret22');
  await panel().getByRole('group').getByRole('button', { name: go }).click();
};
const state = async (url = app.url) => (await (await fetch(`${url}/api/v1/alpaca`)).json()) as { state: string; byHand: boolean };

describe('the Alpaca keys', () => {
  it('can be entered, replaced and removed in Settings', async () => {
    await open('/transactions');
    await openKeys();
    await enter('GOODKEY1', 'Connect');
    await panel().getByText('New keys saved.').waitFor();
    await panel().getByText('Your keys are saved and in use.').waitFor();
    expect(await panel().innerText()).not.toContain('GOODKEY1');

    // Keys Alpaca refuses leave the working ones alone.
    await panel().getByRole('button', { name: 'Replace' }).click();
    await enter('WRONGKEY1', 'Replace');
    await panel().getByText('Alpaca did not accept those keys').waitFor();
    expect((await state()).state).toBe('ok');
    await enter('GOODKEY2', 'Replace');
    await panel().getByText('New keys saved.').waitFor();

    await panel().getByRole('button', { name: 'Remove' }).click();
    await panel().getByText('Your transactions and the prices saved so far stay.').waitFor();
    await panel().getByRole('button', { name: 'Cancel' }).click();
    expect((await state()).state).toBe('ok');
    await panel().getByRole('button', { name: 'Remove' }).click();
    await panel().getByRole('button', { name: 'Remove keys' }).click();
    await panel().getByText('Keys removed.').waitFor();
    expect(await state()).toEqual({ state: 'none', byHand: false });
    expect(await app.entries()).toHaveLength(2);
  });

  it('says the indices stopped once the keys are gone, and takes new ones', async () => {
    await fetch(`${app.url}/api/v1/alpaca`, { method: 'PUT', body: JSON.stringify({ id: 'GOODKEY1', secret: 'madeUpSecret22' }) });
    await open('/');
    await page.getByRole('row', { name: /^S&P 500/ }).waitFor();
    await openKeys();
    await panel().getByRole('button', { name: 'Remove' }).click();
    await panel().getByRole('button', { name: 'Remove keys' }).click();
    await panel().getByText('Keys removed.').waitFor();
    await page.getByRole('navigation').getByRole('button', { name: 'Overview' }).click();
    await page.getByText('The S&P 500 and Nasdaq 100 stopped updating because US stocks aren’t connected.').waitFor();
    await openKeys();
    await enter('GOODKEY2', 'Connect');
    await panel().getByText('New keys saved.').waitFor();
    await page.getByRole('navigation').getByRole('button', { name: 'Overview' }).click();
    await page.getByRole('row', { name: /^S&P 500/ }).waitFor();
    await page.getByText('stopped updating because').waitFor({ state: 'detached' });
  });

  it('asks for new keys when Alpaca stops accepting the ones given by hand', async () => {
    const own = await startApp(inject('web'), { ALPACA_KEY_ID: 'OLDKEY111', ALPACA_SECRET_KEY: 'madeUpSecret22' });
    try {
      await expect.poll(() => state(own.url)).toEqual({ state: 'rejected', byHand: true });
      await page.goto(`${own.url}/transactions?lang=en`);
      await openKeys();
      await panel().getByText('Alpaca no longer accepts your saved keys.').waitFor();
      await panel().getByText('added by hand in .env.local').waitFor();
      await panel().getByRole('button', { name: 'Replace' }).click();
      await enter('GOODKEY1', 'Replace');
      await panel().getByText('Your keys are saved and in use.').waitFor();
      await panel().getByRole('button', { name: 'Remove' }).click();
      await panel().getByRole('button', { name: 'Remove keys' }).click();
      await panel().getByText('they stay in .env.local until you delete them').waitFor();
      expect(await state(own.url)).toEqual({ state: 'none', byHand: true });
    } finally {
      own.stop();
    }
  });

  it('promises no prices for money older than the indices’ history', async () => {
    await fetch(`${app.url}/api/v1/alpaca`, { method: 'PUT', body: JSON.stringify({ id: 'GOODKEY1', secret: 'madeUpSecret22' }) });
    await app.post('/entries', { kind: 'deposit', day: '2012-01-05', ccy: 'TRY', amount: 10 });
    type Seen = { keys: { state: string }; periods: { all: { benchmarks: { id: string; worth: Record<string, number | null> }[] } } };
    const spx = async () => ((await (await fetch(`${app.url}/api/v1/view`)).json()) as Seen).periods?.all.benchmarks.find((b) => b.id === 'spx')?.worth.TRY;
    await expect.poll(spx).toBeNull();
    await open('/');
    await page.getByRole('row', { name: /^Dollars/ }).waitFor();
    expect(await page.getByText('They show here once their prices arrive').count()).toBe(0);
  });

  it('refuses another site that tries to change them', async () => {
    for (const method of ['PUT', 'DELETE']) {
      const res = await fetch(`${app.url}/api/v1/alpaca`, { method, headers: { Origin: 'https://example.com' } });
      expect(res.status).toBe(403);
    }
  });
});
