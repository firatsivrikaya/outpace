import type { Ledger, MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, CREATED_ON_USE, US_MARKETS, parseDay, type Asset, type AssetId, type Day } from './domain.ts';
import { quotes, splitsOf } from './feeds/alpaca.ts';
import { bist, bistSplitsOf } from './feeds/bist.ts';
import { crypto } from './feeds/crypto.ts';
import { asObject, asPositive } from './feeds/feed.ts';
import { binance, goldSeries, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import { at, FLAT, screened, series, type Point, type Series } from './series.ts';

// The biggest move between two prices that needs no second look. Real markets reach these rarely: BIST has daily
// limits, funds are spread out, and small US stocks and coins can move a lot in a day.
export const LIMITS = { TEFAS: 0.3, BIST: 0.35, GOLD: 0.25, US: 0.6, CRYPTO: 0.6 };

type Edits = Record<string, number>;

export const fxOf = (store: MarketDb) => ({ USD: series('step', store.points(FX_SERIES.USD)), EUR: series('step', store.points(FX_SERIES.EUR)) });

type LiraRates = ReturnType<typeof fxOf>;

// A source's prices with the user's own on the days they gave one, so the next published price takes over. A day the
// source has nothing for takes the user's price as well.
function corrected(points: readonly Point[], edits: Edits, limit: number, splits: readonly Point[] = []): Series {
  const source = screened(series('step', points.filter((p) => edits[p.day] === undefined)), limit, splits);
  return { ...series('step', [...source.points, ...Object.entries(edits).map(([day, bid]) => ({ day: parseDay(day), bid }))]), ...(source.held ? { held: source.held } : {}) };
}

// How each asset's price series is assembled and which source the user should see its age from. Keyed by the
// asset's price series, then by its market.
const PRICES: Record<string, { source: string | null; build(store: MarketDb, fx: LiraRates, id: string, edits?: Edits): Series }> = {
  CASH: { source: null, build: () => FLAT },
  DEPOSIT: { source: null, build: () => FLAT },
  BIST: { source: bist.id, build: (store, _fx, id, edits = {}) => corrected(store.points(id), edits, LIMITS.BIST, store.points(bistSplitsOf(id.split(':')[1]))) },
  CRYPTO: { source: crypto.id, build: (store, _fx, id, edits = {}) => corrected(store.points(id), edits, LIMITS.CRYPTO) },
  ...Object.fromEntries(
    US_MARKETS.map((m) => [
      m,
      {
        source: quotes.id,
        // The closes, then the latest trade once it's newer than the last of them. Quotes can stop while closes go on.
        build: (store: MarketDb, _fx: LiraRates, id: string, edits: Edits = {}) => {
          const live = store.points(id.replace(/:close$/, ':live')).at(-1);
          const closes = store.points(id);
          const joined = live && live.day >= (closes.at(-1)?.day ?? live.day) ? [...closes.filter((p) => p.day < live.day), live] : closes;
          return corrected(joined, edits, LIMITS.US, store.points(splitsOf(id.split(':')[1])));
        },
      },
    ]),
  ),
  TEFAS: { source: tefas.id, build: (store, _fx, id, edits = {}) => corrected(store.points(id), edits, LIMITS.TEFAS) },
  [XAU_SERIES]: { source: binance.id, build: (store, _fx, _id, edits = {}) => corrected(store.points(XAU_SERIES), edits, LIMITS.GOLD) },
  GOLD: {
    source: binance.id,
    build: (store, fx, id, edits = {}) => corrected(goldSeries(id, store.points(XAU_SERIES), fx.USD).points, edits, LIMITS.GOLD),
  },
};

export const pricing = (a: Asset) => PRICES[a.priceSeries] ?? PRICES[a.market];

export const splitsFor = (store: MarketDb, market: string, symbol: string) =>
  US_MARKETS.includes(market) ? store.points(splitsOf(symbol)) : market === 'BIST' ? store.points(bistSplitsOf(symbol)) : [];

const parseEdits = (raw: unknown): Record<string, Edits> =>
  Object.fromEntries(
    Object.entries(asObject(raw, 'Price corrections')).map(([asset, days]) => [
      asset,
      Object.fromEntries(Object.entries(asObject(days, `Price corrections for ${asset}`)).map(([day, bid]) => [day, asPositive(bid, `Price correction for ${asset} on ${day}`)])),
    ]),
  );

export const priceEditsOf = (ledger: Ledger) => ledger.pref('prices', parseEdits, {});

export const fundSeries = (store: MarketDb, ledger: Ledger, asset: AssetId) => PRICES[asset.split(':')[0]].build(store, fxOf(store), asset, priceEditsOf(ledger)[asset]);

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
  const s = pricing(known).build(store, fxOf(store), known.priceSeries, priceEditsOf(ledger)[asset]);
  return s.points.some((p) => p.day <= day) ? at(s, day).bid : null;
}
