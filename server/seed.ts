import { openStore } from './db.ts';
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

const txn = (id: string, assetId: string, day: string, kind: Txn['kind'], qty: number, price: number, fee = 0): Txn => ({
  id,
  assetId: parseAssetId(assetId),
  day: parseDay(day),
  kind,
  qty,
  price,
  ccy: 'TRY',
  fee,
});

const TXNS = [
  txn('seed-1', 'TEFAS:TTE', '2025-02-10', 'buy', 100_000, 0.786523),
  txn('seed-2', 'GOLD:GAUTRY', '2025-03-11', 'buy', 20, 3440, 25),
  txn('seed-3', 'TEFAS:TTE', '2025-06-16', 'buy', 50_000, 0.876174),
  txn('seed-4', 'GOLD:GAUTRY', '2025-11-17', 'sell', 5, 5460, 10),
];

const store = openStore(process.env.OUTPACE_DB ?? 'data/outpace.db');
ASSETS.forEach((a) => store.putAsset(a));
TXNS.forEach((t) => store.putTxn(t));
console.log(`Seeded ${ASSETS.length} assets and ${TXNS.length} transactions`);
