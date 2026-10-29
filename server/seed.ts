import { join } from 'node:path';
import { openLedger, openMarket } from './db.ts';
import { parseAssetId, parseDay, type Asset, type Txn } from './domain.ts';

// Made-up transactions at roughly the market prices of their days. None of it comes from a real account.
const ASSETS: Asset[] = [
  {
    id: parseAssetId('TEFAS:TTE'),
    market: 'TEFAS',
    symbol: 'TTE',
    quote: 'TRY',
    unit: 'share',
    names: { en: 'İş Portföy BIST technology equity fund', tr: 'İş Portföy BIST Teknoloji Hisse Fonu' },
    priceSeries: 'TEFAS:TTE',
  },
  {
    id: parseAssetId('GOLD:GAUTRY'),
    market: 'GOLD',
    symbol: 'GAUTRY',
    quote: 'TRY',
    unit: 'g',
    names: { en: 'Gram gold · 24 karat', tr: 'Gram altın · 24 ayar' },
    priceSeries: 'GOLD:GAUTRY',
  },
];

const trade = (id: string, asset: string, day: string, kind: 'buy' | 'sell', qty: number, price: number, fee = 0): Txn => ({
  id,
  day: parseDay(day),
  broker: 'manual',
  kind,
  asset: parseAssetId(asset),
  qty,
  price,
  ccy: 'TRY',
  fee,
  funding: 'external',
});

const TXNS = [
  trade('seed-1', 'TEFAS:TTE', '2025-02-10', 'buy', 100_000, 0.786523),
  trade('seed-2', 'GOLD:GAUTRY', '2025-03-11', 'buy', 20, 3440, 25),
  trade('seed-3', 'TEFAS:TTE', '2025-06-16', 'buy', 50_000, 0.876174),
  trade('seed-4', 'GOLD:GAUTRY', '2025-11-17', 'sell', 5, 5460, 10),
];

const data = process.env.OUTPACE_DATA ?? 'data';
const market = openMarket(join(data, 'market.db'));
const ledger = openLedger(join(data, 'users', 'default.db'));
ASSETS.forEach((a) => market.putAsset(a));
TXNS.forEach((t) => ledger.record(t));
console.log(`Seeded ${ASSETS.length} assets and ${TXNS.length} transactions`);
