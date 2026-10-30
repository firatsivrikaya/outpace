import type { Ledger, MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, PERIODS, US_MARKETS, parseTxn, todayIn, type Asset, type Day, type Profile, type Txn } from './domain.ts';
import { bist, bistSplitsOf } from './feeds/bist.ts';
import { alpaca, catalog, closesOf, dividendsOf, splitsOf } from './feeds/alpaca.ts';
import { cpi, CPI_SERIES } from './feeds/cpi.ts';
import { refresh, stateOf, type Feed, type Need } from './feeds/feed.ts';
import { binance, dealerSeries, truncgil, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES, tcmb } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import { buildReport, inEach, positions, windowOf, type Benchmark } from './report.ts';
import type { AssetView, ClassId, EntryView, HoldingView, ImportPreview, View } from '../shared/view.ts';
import { parseMidas } from './import/midas.ts';
import { converter, type FxSeries } from './money.ts';
import { at, FLAT, series, totalReturn, type Series } from './series.ts';

export const FEEDS: Feed[] = [tefas, tcmb, binance, truncgil, cpi, alpaca, bist];

// How each asset's price series is assembled and which source the user should see its age from. Keyed by the
// asset's price series, then by its market.
const PRICES: Record<string, { source: string | null; build(store: MarketDb, fx: FxSeries, id: string): Series }> = {
  CASH: { source: null, build: () => FLAT },
  BIST: { source: bist.id, build: (store, _fx, id) => series('step', store.points(id)) },
  ...Object.fromEntries(US_MARKETS.map((m) => [m, { source: alpaca.id, build: (store: MarketDb, _fx: FxSeries, id: string) => series('step', store.points(id)) }])),
  TEFAS: { source: tefas.id, build: (store, _fx, id) => series('step', store.points(id)) },
  GOLD: {
    source: truncgil.id,
    build: (store, fx, id) => dealerSeries(id, store.points(XAU_SERIES), fx.USD, store.points(id)),
  },
};

const pricing = (a: Asset) => PRICES[a.priceSeries] ?? PRICES[a.market];

// What the ledgers will look up: every entry's day, the start of every period, and the TEFAS funds they touch.
export function needOf(ledgers: Txn[][], today: Day): Need {
  const txns = ledgers.flat();
  const held = txns.flatMap((t) => ('asset' in t && t.asset ? [t.asset.split(':')] : []));
  const funds = held.filter(([market]) => market === 'TEFAS').map(([, symbol]) => symbol);
  const stocks = held.filter(([market]) => US_MARKETS.includes(market)).map(([, symbol]) => symbol);
  return {
    today,
    days: [...txns.map((t) => t.day), ...PERIODS.map((p) => windowOf(p, today, txns).t0), today],
    funds: [...new Set(funds)],
    stocks: [...new Set(stocks)],
    bist: [...new Set(held.filter(([market]) => market === 'BIST').map(([, symbol]) => symbol))],
  };
}

// One scheduler pass: each feed fetches if its ttl ran out or the ledgers need points it lacks.
export async function tick(market: MarketDb, ledgers: Ledger[], fetchFn: typeof fetch = fetch, now = Date.now()) {
  const need = needOf(ledgers.map((l) => l.transactions()), todayIn(now));
  await Promise.all([...FEEDS, catalog].map((f) => refresh(f, { store: market, fetch: fetchFn, need }, now)));
}

const CLASS_OF: Record<string, ClassId> = {
  TEFAS: 'fund',
  BIST: 'bist',
  GOLD: 'gold',
  CASH: 'fx',
  CRYPTO: 'crypto',
  NASDAQ: 'us',
  NYSE: 'us',
  NYSEARCA: 'us',
  AMEX: 'us',
  BATS: 'us',
};

// Reads only what is stored; fetching is the scheduler's job, so a slow source never delays a request.
export function view(store: MarketDb, ledger: Ledger, profile: Profile, now = Date.now()): View {
  const { home, display } = profile;
  const txns = ledger.transactions();
  const today = todayIn(now);
  // Only what the ledger touches: the catalog holds thousands of stocks nobody here owns.
  const touched = new Set(txns.flatMap((t) => ('asset' in t && t.asset ? [t.asset] : [])));
  const assets = [...BUILT_IN_ASSETS, ...[...touched].flatMap((id) => (BUILT_IN_ASSETS.some((a) => a.id === id) ? [] : (store.asset(id) ?? [])))];
  const fx: FxSeries = { USD: series('step', store.points(FX_SERIES.USD)), EUR: series('step', store.points(FX_SERIES.EUR)) };
  const cpiSeries = series('cpi', store.points(CPI_SERIES));
  const splits = new Map(assets.map((a) => [a.id, US_MARKETS.includes(a.market) ? store.points(splitsOf(a.symbol)) : a.market === 'BIST' ? store.points(bistSplitsOf(a.symbol)) : []]));
  const market = {
    prices: new Map(assets.map((a) => [a.id, pricing(a).build(store, fx, a.priceSeries)])),
    splits,
    fx,
    cpi: cpiSeries,
  };
  // Each benchmark is measured in its own currency. An index whose prices have not arrived yet is left out.
  const index = (id: string, en: string, tr: string, symbol: string): Benchmark[] => {
    const closes = store.points(closesOf(symbol));
    return closes.length === 0 ? [] : [{ id, names: { en, tr }, ccy: 'USD', series: totalReturn(closes, store.points(dividendsOf(symbol)), store.points(splitsOf(symbol))) }];
  };
  const benchmarks: Benchmark[] = [
    { id: 'cpi', names: { en: 'Turkish CPI', tr: 'TÜFE' }, ccy: home, series: cpiSeries },
    ...index('spx', 'S&P 500', 'S&P 500', 'SPY'),
    ...index('ndx', 'Nasdaq 100', 'Nasdaq 100', 'QQQ'),
  ];
  const reports = PERIODS.map((p) => buildReport(assets, txns, market, benchmarks, p, today, profile));
  const convert = converter(fx, home);
  const held = positions(assets, txns, convert, display, splits);
  const byId = new Map(assets.map((a) => [a.id, a]));
  const foreignCash = (a: Asset) => a.market === 'CASH' && a.quote !== home;
  const rate = (ccy: string) => {
    const { bid, ask } = at(fx[ccy], today);
    return { bid, ask };
  };
  const latest = reports[0];
  const periods = {} as View['periods'];
  for (const r of reports) {
    periods[r.period] = { t0: r.t0, returns: r.returns, benchmarks: r.benchmarks, holdings: Object.fromEntries(r.holdings.map((h) => [h.assetId, h.returns])) };
  }

  const holdings: HoldingView[] = latest.holdings.map((h) => {
      const a = byId.get(h.assetId)!;
      const p = held.get(a.id);
      const money = (v: number) => inEach(display, (c) => convert(v, a.quote, c, today));
      return {
        id: a.id,
        // Cash keeps the pair ticker people know it by.
        ticker: foreignCash(a) ? `${a.quote}${home}` : a.symbol,
        names: a.names,
        cls: CLASS_OF[a.market] ?? 'fx',
        unit: a.unit,
        quote: a.quote,
        qty: h.qty,
        bid: money(h.bid),
        ask: money(h.ask),
        ...(foreignCash(a) ? { pair: rate(a.quote) } : {}),
        value: h.value,
        costBasis: p?.costBasis ?? null,
        avgCost: p?.avgCost ?? null,
        firstBought: p?.firstBought ?? null,
        // Foreign cash moves with the TCMB rate that prices it.
        source: a.market === 'CASH' ? (foreignCash(a) ? tcmb.id : null) : pricing(a).source,
        trades: p?.trades ?? [],
      };
    });

  return {
    today,
    sample: false,
    home,
    display,
    fx: Object.fromEntries(Object.keys(fx).map((c) => [c, rate(c)])),
    value: latest.value,
    costBasis: inEach(display, (c) => holdings.reduce((t, h) => t + (h.costBasis ?? h.value)[c], 0)),
    holdings,
    unpriced: latest.unpriced,
    periods,
    sources: FEEDS.map((f) => {
      const { id, names, state, asOf, fetchedAt, error } = stateOf(f, store.source(f.id), now, today);
      return { id, names, state, asOf, fetchedAt, error };
    }),
  };
}

// Lowercases by Turkish rules and drops accents, so "yollari" finds "Yolları" and "is" finds "İş".
export const fold = (s: string) =>
  s
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

export function searchAssets(store: MarketDb, q: string, limit = 50): AssetView[] {
  const needle = fold(q.trim());
  const rank = (a: Asset) => {
    const symbol = fold(a.symbol);
    if (symbol === needle) {
      return 0;
    }
    if (symbol.startsWith(needle)) {
      return 1;
    }
    return symbol.includes(needle) || fold(a.names.en).includes(needle) || fold(a.names.tr).includes(needle) ? 2 : 3;
  };
  const all = [...BUILT_IN_ASSETS, ...store.assets()];
  const known = new Set<string>();
  return all
    .filter((a) => !known.has(a.id) && known.add(a.id))
    .map((a) => ({ a, r: rank(a) }))
    .filter(({ r }) => r < 3)
    .sort((x, y) => x.r - y.r || x.a.symbol.localeCompare(y.a.symbol))
    .slice(0, limit)
    .map(({ a }) => ({ id: a.id, market: a.market, symbol: a.symbol, quote: a.quote, names: a.names }));
}

export const entriesOf = (ledger: Ledger) => [...ledger.transactions()].reverse() as EntryView[];

// A manual entry. The server gives it its id, and a TEFAS or BIST code it hasn't seen joins the catalog: there is
// no list of either to check against, so the price feed finds out whether the code is real.
export function addEntry(market: MarketDb, ledger: Ledger, body: Record<string, unknown>, id: string) {
  const t = parseTxn({ ...body, id, broker: 'manual' });
  if ('asset' in t && t.asset && !BUILT_IN_ASSETS.some((a) => a.id === t.asset) && !market.asset(t.asset)) {
    const [m, symbol] = t.asset.split(':');
    if (m !== 'TEFAS' && m !== 'BIST') {
      throw new Error(`Unknown asset ${t.asset}`);
    }
    market.putAsset({ id: t.asset, market: m, symbol, quote: 'TRY', unit: 'share', names: { en: symbol, tr: symbol }, priceSeries: t.asset });
  }
  ledger.record(t);
  return t;
}

const resolverOf = (market: MarketDb) => {
  const usable = new Map(market.assets().filter((a) => US_MARKETS.includes(a.market)).map((a) => [a.symbol, a.id]));
  return (symbol: string) => usable.get(symbol) ?? null;
};

export function previewMidas(market: MarketDb, text: string): ImportPreview {
  const { txns, skipped, unrecognised, unknown } = parseMidas(text, resolverOf(market));
  const kinds: Record<string, number> = {};
  for (const t of txns) {
    kinds[t.kind] = (kinds[t.kind] ?? 0) + 1;
  }
  return { entries: txns.length, kinds, skipped, unrecognised, unknown };
}

// Writes nothing unless every row can be placed. Rerunning a file changes nothing.
export function commitMidas(market: MarketDb, ledger: Ledger, text: string) {
  const { txns, unknown, unrecognised } = parseMidas(text, resolverOf(market));
  if (unknown.length > 0 || unrecognised > 0) {
    throw new Error('Some rows cannot be placed yet');
  }
  txns.forEach((t) => ledger.record(t));
  return txns.length;
}

export const undoMidas = (ledger: Ledger) => ledger.transactions().filter((t) => t.broker === 'midas').forEach((t) => ledger.remove(t.id));

