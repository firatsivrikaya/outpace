import type { Ledger, MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, CREATED_ON_USE, US_MARKETS, parseDay, type Asset, type AssetId, type Day } from './domain.ts';
import { quotes, splitsOf } from './feeds/alpaca.ts';
import { bist, bistSplitsOf } from './feeds/bist.ts';
import { crypto } from './feeds/crypto.ts';
import { binance, goldSeries, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import type { FxSeries } from './money.ts';
import { at, FLAT, series, type Series } from './series.ts';

// How each asset's price series is assembled and which source the user should see its age from. Keyed by the
// asset's price series, then by its market.
const PRICES: Record<string, { source: string | null; build(store: MarketDb, fx: FxSeries, id: string): Series }> = {
  CASH: { source: null, build: () => FLAT },
  DEPOSIT: { source: null, build: () => FLAT },
  BIST: { source: bist.id, build: (store, _fx, id) => series('step', store.points(id)) },
  CRYPTO: { source: crypto.id, build: (store, _fx, id) => series('step', store.points(id)) },
  ...Object.fromEntries(
    US_MARKETS.map((m) => [
      m,
      {
        source: quotes.id,
        // The closes, then the latest trade once it's newer than the last of them. Quotes can stop while closes go on.
        build: (store: MarketDb, _fx: FxSeries, id: string) => {
          const live = store.points(id.replace(/:close$/, ':live')).at(-1);
          const closes = store.points(id);
          return series('step', live && live.day >= (closes.at(-1)?.day ?? live.day) ? [...closes.filter((p) => p.day < live.day), live] : closes);
        },
      },
    ]),
  ),
  TEFAS: { source: tefas.id, build: (store, _fx, id) => series('step', store.points(id)) },
  GOLD: {
    source: binance.id,
    build: (store, fx, id) => goldSeries(id, store.points(XAU_SERIES), fx.USD),
  },
};

export const pricing = (a: Asset) => PRICES[a.priceSeries] ?? PRICES[a.market];

export const splitsFor = (store: MarketDb, market: string, symbol: string) =>
  US_MARKETS.includes(market) ? store.points(splitsOf(symbol)) : market === 'BIST' ? store.points(bistSplitsOf(symbol)) : [];

export const priceEditsOf = (ledger: Ledger) => ledger.pref<Record<string, Record<string, number>>>('prices', {});

// TEFAS's prices with the user's corrections on the days they made them, so the next published price takes over.
export function fundSeries(store: MarketDb, ledger: Ledger, asset: AssetId) {
  const edits = priceEditsOf(ledger)[asset] ?? {};
  return series('step', [...store.points(asset).filter((p) => edits[p.day] === undefined), ...Object.entries(edits).map(([day, bid]) => ({ day: parseDay(day), bid }))]);
}

// The price a day uses, corrections included, in the asset's own currency. Null when nothing is known that far back.
export function priceOn(store: MarketDb, ledger: Ledger, asset: AssetId, day: Day) {
  const known = BUILT_IN_ASSETS.find((a) => a.id === asset) ?? store.asset(asset);
  // Funds and BIST stocks have prices before they're assets: the code is all anyone has typed yet.
  if (CREATED_ON_USE.includes(asset.split(':')[0])) {
    const own = fundSeries(store, ledger, asset);
    return own.points.some((p) => p.day <= day) ? at(own, day).bid : null;
  }
  if (!known || known.market === 'CASH') {
    return null;
  }
  const fx = { USD: series('step', store.points(FX_SERIES.USD)), EUR: series('step', store.points(FX_SERIES.EUR)) };
  const s = pricing(known).build(store, fx, known.priceSeries);
  return s.points.some((p) => p.day <= day) ? at(s, day).bid : null;
}
