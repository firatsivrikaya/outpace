import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openLedger, openMarket } from './db.ts';
import { parseAssetId, type Asset, type AssetId } from './domain.ts';
import { closesOf, exchangeOf } from './feeds/alpaca.ts';
import { parseMidas } from './import/midas.ts';

// Previews by default and contacts nothing. --commit looks each traded ticker up at Alpaca, writes the entries, and
// keeps a copy of the ledger first: copying that file back undoes the import. Rerunning it changes nothing.
const file = process.argv[2];
const commit = process.argv.includes('--commit');
if (!file) {
  console.error('Usage: node server/import-midas.ts <all-history.csv> [--commit]');
  process.exit(1);
}
try {
  process.loadEnvFile('.env.local');
} catch {}

const text = readFileSync(file, 'utf8');
const data = process.env.OUTPACE_DATA ?? 'data';
const count = (entries: { kind: string }[]) => {
  const out: Record<string, number> = {};
  for (const t of entries) {
    out[t.kind] = (out[t.kind] ?? 0) + 1;
  }
  return out;
};

if (!commit) {
  const { txns, skipped, unrecognised } = parseMidas(text, (s) => parseAssetId(`US:${s}`));
  console.log('Preview only. Nothing was written and nothing left this machine.');
  console.log({ entries: txns.length, ...count(txns), skipped, unrecognised });
  console.log('Add --commit to look the tickers up at Alpaca and import.');
  process.exit(0);
}

const path = join(data, 'users', 'default.db');
if (existsSync(path) && openLedger(path).transactions().some((t) => t.broker !== 'midas')) {
  console.error(`${path} holds entries from elsewhere, such as the seed trades. Move it aside first.`);
  process.exit(1);
}

const symbols = new Set<string>();
parseMidas(text, (s) => {
  symbols.add(s);
  return parseAssetId(`US:${s}`);
});

const ALIASES: Record<string, string> = { ARCA: 'NYSEARCA' };
const resolved = new Map<string, AssetId>();
const market = openMarket(join(data, 'market.db'));
for (const symbol of symbols) {
  const found = await exchangeOf(fetch, symbol);
  if (found) {
    const m = ALIASES[found.exchange] ?? found.exchange;
    const asset: Asset = {
      id: parseAssetId(`${m}:${symbol}`),
      market: m,
      symbol,
      quote: 'USD',
      unit: 'share',
      names: { en: found.name, tr: found.name },
      priceSeries: closesOf(symbol),
    };
    market.putAsset(asset);
    resolved.set(symbol, asset.id);
  }
}

const { txns, skipped, unknown, unrecognised } = parseMidas(text, (s) => resolved.get(s) ?? null);
if (unknown.length > 0 || unrecognised > 0) {
  console.error('Nothing imported.', { unknownSymbols: unknown, unrecognised });
  process.exit(1);
}
if (existsSync(path)) {
  copyFileSync(path, `${path}.before-import-${Date.now()}`);
}
const ledger = openLedger(path);
txns.forEach((t) => ledger.record(t));
console.log('Imported.', { entries: txns.length, ...count(txns), skipped });
