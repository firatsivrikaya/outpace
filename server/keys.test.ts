import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkKeys, connected, loadKeys, parseKeys, saveKeys } from './keys.ts';

const forget = () => {
  delete process.env.ALPACA_KEY_ID;
  delete process.env.ALPACA_SECRET_KEY;
};
const answering = (status: number) => (async () => new Response('{}', { status })) as unknown as typeof fetch;

describe('Alpaca keys', () => {
  afterEach(forget);

  it('takes two keys and trims what was pasted around them', () => {
    expect(parseKeys({ id: ' MADEUPKEY1\n', secret: 'madeUpSecret22' })).toEqual({ id: 'MADEUPKEY1', secret: 'madeUpSecret22' });
  });

  it.each([{}, { id: 'MADEUPKEY1' }, { id: 'short', secret: 'madeUpSecret22' }, { id: 'MADEUPKEY1', secret: 'two\nLINES=1' }, { id: 7, secret: 8 }])('refuses %j', (raw) => {
    expect(() => parseKeys(raw)).toThrow('do not look like Alpaca keys');
  });

  it('says whether Alpaca took the keys or could not be asked', async () => {
    const keys = { id: 'MADEUPKEY1', secret: 'madeUpSecret22' };
    await expect(checkKeys(keys, answering(200))).resolves.toBeUndefined();
    await expect(checkKeys(keys, answering(401))).rejects.toThrow('did not accept');
    await expect(checkKeys(keys, answering(403))).rejects.toThrow('did not accept');
    await expect(checkKeys(keys, answering(500))).rejects.toThrow('could not be reached');
  });

  it('connects at once when saved, and again from the file after a restart', () => {
    forget();
    const file = join(mkdtempSync(join(tmpdir(), 'outpace-keys-')), 'keys.txt');
    loadKeys(file);
    expect(connected()).toBe(false);
    saveKeys(file, { id: 'MADEUPKEY1', secret: 'madeUpSecret22' });
    expect(connected()).toBe(true);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8')).toContain('ALPACA_KEY_ID=MADEUPKEY1\n');
    forget();
    expect(connected()).toBe(false);
    loadKeys(file);
    expect(connected()).toBe(true);
  });
});
