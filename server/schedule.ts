import type { Ledger, MarketDb } from './db.ts';
import { PERIODS, US_MARKETS, todayIn, type AssetId, type Day, type Txn } from './domain.ts';
import { alpaca, catalog, quotes } from './feeds/alpaca.ts';
import { bist } from './feeds/bist.ts';
import { cpi, usCpi } from './feeds/cpi.ts';
import { crypto } from './feeds/crypto.ts';
import { refresh, type Feed, type Need } from './feeds/feed.ts';
import { binance } from './feeds/gold.ts';
import { fetchRates, tcmb } from './feeds/tcmb.ts';
import { MONEY_MARKET, tefas } from './feeds/tefas.ts';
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
    funds: [...new Set([...funds, MONEY_MARKET])],
    stocks: [...new Set(stocks)],
    bist: [...new Set(held.filter(([market]) => market === 'BIST').map(([, symbol]) => symbol))],
    crypto: [...new Set(held.filter(([market]) => market === 'CRYPTO').map(([, symbol]) => symbol))],
  };
}

// Short, so prices that change during the day reach the screen soon after they do. A feed still fetches only once its
// ttl runs out, so slow sources aren't asked any more often.
const EVERY = 15_000;

// A pass starts 15 seconds after the last one ends, or at once after a write, and never overlaps itself.
export function scheduler(pass: () => Promise<void>) {
  let warm = false;
  let running = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout>;
  async function now() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    clearTimeout(timer);
    try {
      await pass();
    } catch (e) {
      console.error('Scheduler pass failed', e);
    }
    warm = true;
    running = false;
    if (again) {
      again = false;
      void now();
    } else {
      timer = setTimeout(now, EVERY);
    }
  }
  return { now, warm: () => warm };
}

const SOURCES: Record<string, { feed: Feed; holds: keyof Pick<Need, 'funds' | 'stocks' | 'bist' | 'crypto'> }> = {
  TEFAS: { feed: tefas, holds: 'funds' },
  BIST: { feed: bist, holds: 'bist' },
  CRYPTO: { feed: crypto, holds: 'crypto' },
  ...Object.fromEntries(US_MARKETS.map((m) => [m, { feed: alpaca, holds: 'stocks' as const }])),
};

// Prices for something the ledgers don't hold yet, fetched while someone waits on the form. A source that can't answer
// just leaves the form without a suggested price.
export async function fetchPrices(market: MarketDb, asset: AssetId, day: Day, fetchFn: typeof fetch = fetch) {
  const [m, symbol] = asset.split(':');
  const need: Need = { today: todayIn(), days: [day], funds: [], bist: [], crypto: [], stocks: [] };
  if (m === 'GOLD') {
    await Promise.all([fetchRates(market, fetchFn, [day]), binance.pull({ store: market, fetch: fetchFn, need })]).catch(() => {});
    return;
  }
  const source = SOURCES[m];
  if (!source || (source.holds === 'stocks' && !market.asset(asset))) {
    return;
  }
  await source.feed.pull({ store: market, fetch: fetchFn, need: { ...need, [source.holds]: [symbol] } }).catch(() => {});
}

// One scheduler pass: each feed fetches if its ttl ran out or the ledgers need points it lacks.
export async function tick(market: MarketDb, ledgers: Ledger[], fetchFn: typeof fetch = fetch, now = Date.now()) {
  const need = needOf(ledgers.map((l) => l.transactions()), todayIn(now));
  await Promise.all([...FEEDS, catalog, quotes].map((f) => refresh(f, { store: market, fetch: fetchFn, need }, now)));
}
