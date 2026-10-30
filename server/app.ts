import type { Ledger, MarketDb } from './db.ts';
import { CASH_ASSETS, PERIODS, US_MARKETS, todayIn, type Asset, type Day, type Profile, type Txn } from './domain.ts';
import { alpaca, closesOf, dividendsOf, splitsOf } from './feeds/alpaca.ts';
import { cpi, CPI_SERIES } from './feeds/cpi.ts';
import { refresh, stateOf, type Feed, type Need } from './feeds/feed.ts';
import { binance, GRAM_LIVE_SERIES, gramSeries, truncgil, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES, tcmb } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import { buildReport, inEach, positions, windowOf, type Benchmark } from './report.ts';
import type { ClassId, HoldingView, View } from '../shared/view.ts';
import { converter, type FxSeries } from './money.ts';
import { at, FLAT, series, totalReturn, type Series } from './series.ts';

export const FEEDS: Feed[] = [tefas, tcmb, binance, truncgil, cpi, alpaca];

// How each asset's price series is assembled and which source the user should see its age from. Keyed by the
// asset's price series, then by its market.
const PRICES: Record<string, { source: string | null; build(store: MarketDb, fx: FxSeries, id: string): Series }> = {
  CASH: { source: null, build: () => FLAT },
  ...Object.fromEntries(US_MARKETS.map((m) => [m, { source: alpaca.id, build: (store: MarketDb, _fx: FxSeries, id: string) => series('step', store.points(id)) }])),
  TEFAS: { source: tefas.id, build: (store, _fx, id) => series('step', store.points(id)) },
  'GOLD:GAUTRY': {
    source: truncgil.id,
    build: (store, fx) => gramSeries(store.points(XAU_SERIES), fx.USD, store.points(GRAM_LIVE_SERIES)),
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
  };
}

// One scheduler pass: each feed fetches if its ttl ran out or the ledgers need points it lacks.
export async function tick(market: MarketDb, ledgers: Ledger[], fetchFn: typeof fetch = fetch, now = Date.now()) {
  const need = needOf(ledgers.map((l) => l.transactions()), todayIn(now));
  await Promise.all(FEEDS.map((f) => refresh(f, { store: market, fetch: fetchFn, need }, now)));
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
  const assets = [...CASH_ASSETS, ...store.assets()];
  const txns = ledger.transactions();
  const today = todayIn(now);
  const fx: FxSeries = { USD: series('step', store.points(FX_SERIES.USD)), EUR: series('step', store.points(FX_SERIES.EUR)) };
  const cpiSeries = series('cpi', store.points(CPI_SERIES));
  const market = {
    prices: new Map(assets.map((a) => [a.id, pricing(a).build(store, fx, a.priceSeries)])),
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
  const held = positions(assets, txns, convert, display);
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
    periods,
    sources: FEEDS.map((f) => {
      const { id, names, state, asOf, fetchedAt, error } = stateOf(f, store.source(f.id), now, today);
      return { id, names, state, asOf, fetchedAt, error };
    }),
  };
}
