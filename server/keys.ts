import { existsSync, writeFileSync } from 'node:fs';
import { asObject, fetchOk } from './feeds/feed.ts';

// Alpaca's keys, which US stocks need. They come from the environment, or from a file the app writes when someone
// connects on the screen. They are never sent back to the page.
const NAMES = ['ALPACA_KEY_ID', 'ALPACA_SECRET_KEY'] as const;
const SHAPE = /^[A-Za-z0-9]{8,128}$/;

export const connected = () => NAMES.every((name) => Boolean(process.env[name]));

export function loadKeys(file: string) {
  if (!connected() && existsSync(file)) {
    process.loadEnvFile(file);
  }
}

export function parseKeys(raw: unknown) {
  const { id, secret } = asObject(raw, 'Keys');
  const [keyId, secretKey] = [id, secret].map((v) => (typeof v === 'string' ? v.trim() : ''));
  if (!SHAPE.test(keyId) || !SHAPE.test(secretKey)) {
    throw new Error('Those do not look like Alpaca keys');
  }
  return { id: keyId, secret: secretKey };
}

// Asks the host the stock list comes from, which answers paper-trading keys only: keys it accepts work everywhere
// the app uses them.
export async function checkKeys({ id, secret }: { id: string; secret: string }, fetchFn: typeof fetch = fetch) {
  const headers = { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret };
  await fetchOk(fetchFn, 'https://paper-api.alpaca.markets/v2/assets/SPY', { headers }).catch((e: Error) => {
    throw new Error(/answered 40[13]$/.test(e.message) ? 'Alpaca did not accept those keys' : 'Alpaca could not be reached');
  });
}

export function saveKeys(file: string, { id, secret }: { id: string; secret: string }) {
  writeFileSync(file, `# Alpaca keys for US stocks. Outpace wrote this file.\n${NAMES[0]}=${id}\n${NAMES[1]}=${secret}\n`, { mode: 0o600 });
  process.env[NAMES[0]] = id;
  process.env[NAMES[1]] = secret;
}
