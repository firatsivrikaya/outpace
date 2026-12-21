import { describe, expect, it } from 'vitest';
import { app, open, page } from './harness.ts';

const answer = (path: string, body: () => unknown) => page.route(`**/api/v1/${path}`, (route) => route.fulfill({ json: body() }));

describe('stopping and updating from the page', () => {
  it('offers neither when Outpace runs from its code, and refuses both', async () => {
    await open('/');
    await page.getByRole('contentinfo').last().getByText(/^Outpace \d/).waitFor();
    expect(await page.getByRole('button', { name: 'Quit Outpace' }).count()).toBe(0);
    expect(await page.getByRole('button', { name: 'Restart to update' }).count()).toBe(0);
    expect((await app.post('/quit', {})).status).toBe(400);
    expect((await app.post('/restart', {})).status).toBe(400);
    expect(await app.entries()).toHaveLength(2);
  });

  it('says the new version is starting, then opens it', async () => {
    let version = '1.0.0';
    await answer('running', () => ({ controls: true, update: version === '1.0.0' ? '1.1.0' : null }));
    await answer('version', () => ({ version, commit: null }));
    await answer('restart', () => ({}));
    await open('/');
    await page.getByText('Outpace 1.1.0 is ready.').waitFor();
    await page.getByRole('button', { name: 'Restart to update' }).click();
    await page.getByRole('heading', { name: 'Starting Outpace 1.1.0…' }).waitFor();
    version = '1.1.0';
    await page.getByText('Outpace 1.1.0', { exact: true }).waitFor();
    expect(await page.getByRole('button', { name: 'Restart to update' }).count()).toBe(0);
  });

  it('says so when the new version could not start', async () => {
    let up = true;
    await answer('running', () => ({ controls: true, update: '1.1.0' }));
    await page.route('**/api/v1/version', (route) => (up ? route.fulfill({ json: { version: '1.0.0', commit: null } }) : route.abort()));
    await answer('restart', () => {
      up = false;
      return {};
    });
    await open('/');
    await page.getByRole('button', { name: 'Restart to update' }).click();
    await page.waitForTimeout(1500);
    up = true;
    await page.getByRole('heading', { name: 'Outpace 1.1.0 didn’t start' }).waitFor();
    await page.getByRole('button', { name: 'Back to Outpace' }).waitFor();
  });

  it('says Outpace has stopped after Quit', async () => {
    await answer('running', () => ({ controls: true, update: null }));
    await answer('quit', () => ({}));
    await open('/');
    await page.getByRole('button', { name: 'Quit Outpace' }).click();
    await page.getByRole('heading', { name: 'Outpace has stopped' }).waitFor();
  });
});
