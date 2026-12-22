import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { SourceRow } from './db.ts';
import { asObject, fetchOk } from './feeds/feed.ts';
import type { KeysView } from '../shared/view.ts';

// Alpaca's keys, which US stocks need. They come from the environment, or from a file the app writes when someone
// connects on the screen. They are never sent back to the page.
const NAMES = ['ALPACA_KEY_ID', 'ALPACA_SECRET_KEY'] as const;
const SHAPE = /^[A-Za-z0-9]{8,128}$/;

export const connected = () => NAMES.every((name) => Boolean(process.env[name]));

// Whether keys were also given by hand, in .env.local or the environment. The app never edits those.
let byHand = false;
// When the keys in use were chosen. What a source said before then was about other keys.
let since = 0;

function use(values: Partial<Record<string, string>>) {
  for (const name of NAMES) {
    if (values[name]) {
      process.env[name] = values[name];
    } else {
      delete process.env[name];
    }
  }
  since = Date.now();
}

// The file holds what was last chosen on the screen, so it wins over keys given by hand. Otherwise a replaced key
// would come back at the next start.
export function loadKeys(file: string) {
  byHand = connected();
  use(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : process.env);
}

// Alpaca answers 401 for keys it doesn't know, and only for that.
export function keysState(sources: SourceRow[]): KeysView {
  const refused = sources.some((s) => s.attemptedAt !== null && s.attemptedAt >= since && s.error?.endsWith('answered 401'));
  return { state: !connected() ? 'none' : refused ? 'rejected' : 'ok', byHand };
}

export function parseKeys(raw: unknown) {
  const { id, secret } = asObject(raw, 'Keys');
  const [keyId, secretKey] = [id, secret].map((v) => (typeof v === 'string' ? v.trim() : ''));
  if (!SHAPE.test(keyId) || !SHAPE.test(secretKey)) {
    throw new Error('Those do not look like Alpaca keys. Copy both from your Alpaca account.');
  }
  return { id: keyId, secret: secretKey };
}

// Asks the host the stock list comes from, which answers paper-trading keys only: keys it accepts work everywhere
// the app uses them.
export async function checkKeys({ id, secret }: { id: string; secret: string }, fetchFn: typeof fetch = fetch) {
  const headers = { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret };
  await fetchOk(fetchFn, 'https://paper-api.alpaca.markets/v2/assets/SPY', { headers }).catch((e: Error) => {
    throw new Error(/answered 40[13]$/.test(e.message) ? 'Alpaca did not accept those keys. Copy both again and paste them here.' : 'Alpaca could not be reached. Try again in a minute.');
  });
}

// Whole or not at all, so a crash can't lose keys that work.
function write(file: string, text: string) {
  writeFileSync(`${file}.partial`, text, { mode: 0o600 });
  renameSync(`${file}.partial`, file);
}

export function saveKeys(file: string, { id, secret }: { id: string; secret: string }) {
  write(file, `# Alpaca keys for US stocks. Outpace wrote this file.\n${NAMES[0]}=${id}\n${NAMES[1]}=${secret}\n`);
  use({ [NAMES[0]]: id, [NAMES[1]]: secret });
}

// Keys given by hand would be read again at the next start, so then the file stays, and says there are none.
export function removeKeys(file: string) {
  if (byHand) {
    write(file, `# The Alpaca keys were removed in Outpace, so it ignores any given by hand.\n${NAMES[0]}=\n${NAMES[1]}=\n`);
  } else {
    rmSync(file, { force: true });
  }
  use({});
}
