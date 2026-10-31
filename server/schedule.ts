import type { Ledger, MarketDb } from './db.ts';
import { PERIODS, US_MARKETS, todayIn, type Day, type Txn } from './domain.ts';
import { alpaca, catalog, quotes } from './feeds/alpaca.ts';
import { bist } from './feeds/bist.ts';
import { cpi, usCpi } from './feeds/cpi.ts';
import { crypto } from './feeds/crypto.ts';
import { refresh, type Feed, type Need } from './feeds/feed.ts';
import { binance } from './feeds/gold.ts';
import { tcmb } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import { windowOf } from './report.ts';

export const FEEDS: Feed[] = [tefas, tcmb, binance, cpi, usCpi, alpaca, bist, crypto];

// What the ledgers will look up: every entry's day, the start of every period, and the TEFAS funds they touch.
export function needOf(ledgers: Txn[][], today: Day): Need {
  const txns = ledgers.flat();
  const held = txns.flatMap((t) => ('asset' in t && t.asset ? [t.asset.split(':')] : []));
  const funds = held.filter(([market]) => market === 'TEFAS').map(([, symbol]) => symbol);
  const stocks = held.filter(([market]) => US_MARKETS.includes(market)).map(([, symbol]) => symbol);
  return {
    today,
    days: [...txns.flatMap((t) => (t.kind === 'depositOpen' ? [t.day, t.matures].filter((d) => d <= today) : [t.day])), ...PERIODS.map((p) => windowOf(p, today, txns).t0), today],
    funds: [...new Set(funds)],
    stocks: [...new Set(stocks)],
    bist: [...new Set(held.filter(([market]) => market === 'BIST').map(([, symbol]) => symbol))],
    crypto: [...new Set(held.filter(([market]) => market === 'CRYPTO').map(([, symbol]) => symbol))],
  };
}

// One scheduler pass: each feed fetches if its ttl ran out or the ledgers need points it lacks.
export async function tick(market: MarketDb, ledgers: Ledger[], fetchFn: typeof fetch = fetch, now = Date.now()) {
  const need = needOf(ledgers.map((l) => l.transactions()), todayIn(now));
  await Promise.all([...FEEDS, catalog, quotes].map((f) => refresh(f, { store: market, fetch: fetchFn, need }, now)));
}
