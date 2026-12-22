import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkKeys, connected, keysState, loadKeys, parseKeys, removeKeys, saveKeys } from './keys.ts';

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

  // What the next start sees: what was given by hand, then the file.
  const start = (file: string, hand?: string) => {
    forget();
    if (hand) {
      process.env.ALPACA_KEY_ID = hand;
      process.env.ALPACA_SECRET_KEY = 'handSecret22';
    }
    loadKeys(file);
    return process.env.ALPACA_KEY_ID;
  };
  const place = () => join(mkdtempSync(join(tmpdir(), 'outpace-keys-')), 'keys.txt');
  const made = { id: 'MADEUPKEY1', secret: 'madeUpSecret22' };

  it('keeps a replacement over keys given by hand, after a restart too', () => {
    const file = place();
    expect(start(file, 'HANDKEY1')).toBe('HANDKEY1');
    saveKeys(file, made);
    expect(process.env.ALPACA_KEY_ID).toBe('MADEUPKEY1');
    expect(start(file, 'HANDKEY1')).toBe('MADEUPKEY1');
    expect(keysState([])).toEqual({ state: 'ok', byHand: true });
  });

  it('keeps a removal over keys given by hand, until keys are entered again', () => {
    const file = place();
    start(file, 'HANDKEY1');
    removeKeys(file);
    expect(connected()).toBe(false);
    expect(start(file, 'HANDKEY1')).toBeUndefined();
    expect(keysState([])).toEqual({ state: 'none', byHand: true });
    saveKeys(file, made);
    expect(start(file, 'HANDKEY1')).toBe('MADEUPKEY1');
  });

  it('leaves no file behind when the only keys were its own', () => {
    const file = place();
    start(file);
    saveKeys(file, made);
    removeKeys(file);
    expect(existsSync(file)).toBe(false);
    expect(start(file)).toBeUndefined();
    expect(keysState([])).toEqual({ state: 'none', byHand: false });
  });

  it('reads a 401 as refused keys, but only one given to the keys in use', () => {
    const row = (error: string | null, attemptedAt: number | null) => ({ id: 'quotes', fetchedAt: null, asOf: null, attemptedAt, error });
    const refusal = 'https://data.alpaca.markets/v2/stocks/bars answered 401';
    saveKeys(place(), made);
    const later = Date.now() + 1000;
    expect(keysState([row(null, later), row(refusal, later)]).state).toBe('rejected');
    expect(keysState([row(refusal, 1), row(refusal, null)]).state).toBe('ok');
    expect(keysState([row(refusal.replace('401', '500'), later)]).state).toBe('ok');
  });
});
