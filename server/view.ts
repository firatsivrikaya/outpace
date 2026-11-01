import type { Benchmark } from './benchmarks.ts';
import type { Ledger, MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, CREATED_ON_USE, PERIODS, US_MARKETS, inEach, todayIn, type Asset, type AssetId, type Profile } from './domain.ts';
import { DOLLAR_MONEY_MARKET, closesOf, dividendsOf, quotes, splitsOf } from './feeds/alpaca.ts';
import { BIST_100 } from './feeds/bist.ts';
import { CPI_SERIES, US_CPI_SERIES } from './feeds/cpi.ts';
import { stateOf } from './feeds/feed.ts';
import { FX_SERIES, tcmb } from './feeds/tcmb.ts';
import { MONEY_MARKET, seriesOf } from './feeds/tefas.ts';
import { accrual, depositAsset } from './ledger.ts';
import { converter, type FxSeries } from './money.ts';
import { positions, splitBasis } from './positions.ts';
import { fundSeries, LIMITS, priceEditsOf, pricing, splitsFor } from './pricing.ts';
import { buildReport } from './report.ts';
import { limitsOf, orderOf, targetsOf, uiOf } from './entries.ts';
import { allocationOf, risksOf } from './risks.ts';
import { FEEDS } from './schedule.ts';
import { at, FLAT, screened, series, totalReturn } from './series.ts';
import { VIEW_VERSION } from '../shared/view.ts';
import type { ClassId, HoldingView, SaleView, View } from '../shared/view.ts';

// A ledger restored without its price file still knows what it holds. It shows as unpriced until prices return.
function lostAsset(id: AssetId): Asset[] {
  const [market, symbol] = id.split(':');
  if (US_MARKETS.includes(market)) {
    return [{ id, market, symbol, quote: 'USD', unit: 'share', names: { en: symbol, tr: symbol }, priceSeries: closesOf(symbol) }];
  }
  return CREATED_ON_USE.includes(market) ? [{ id, market, symbol, quote: 'TRY', unit: 'share', names: { en: symbol, tr: symbol }, priceSeries: id }] : [];
}

const CLASS_OF: Record<string, ClassId> = {
  TEFAS: 'fund',
  BIST: 'bist',
  GOLD: 'gold',
  CASH: 'fx',
  DEPOSIT: 'deposit',
  CRYPTO: 'crypto',
  NASDAQ: 'us',
  NYSE: 'us',
  NYSEARCA: 'us',
  AMEX: 'us',
  BATS: 'us',
};

const FEES_ROW = { id: 'fees', ticker: 'Fees', label: { en: 'Fees', tr: 'Ücretler' } };

// Reads only what is stored; fetching is the scheduler's job, so a slow source never delays a request.
export function view(store: MarketDb, ledger: Ledger, profile: Profile, now = Date.now()): View {
  const { home, display } = profile;
  const txns = ledger.transactions();
  const today = todayIn(now);
  // Only what the ledger touches: the catalog holds thousands of stocks nobody here owns.
  const touched = new Set(txns.flatMap((t) => ('asset' in t && t.asset ? [t.asset] : [])));
  const deposits = txns.filter((t) => t.kind === 'depositOpen');
  const assets = [
    ...BUILT_IN_ASSETS,
    ...[...touched].flatMap((id) => (BUILT_IN_ASSETS.some((a) => a.id === id) ? [] : (store.asset(id) ?? lostAsset(id)))),
    ...deposits.map(depositAsset),
  ];
  const fx: FxSeries = { USD: series('step', store.points(FX_SERIES.USD)), EUR: series('step', store.points(FX_SERIES.EUR)) };
  const cpiSeries = series('cpi', store.points(CPI_SERIES));
  const usCpiSeries = series('cpi', store.points(US_CPI_SERIES));
  const splits = new Map(assets.map((a) => [a.id, splitsFor(store, a.market, a.symbol)]));
  const market = {
    prices: new Map(assets.map((a) => [a.id, pricing(a).build(store, fx, a.priceSeries)])),
    splits,
    fx,
    cpi: cpiSeries,
    usCpi: usCpiSeries,
  };
  for (const t of deposits) {
    market.prices.set(depositAsset(t).id, series('step', accrual(t)));
  }
  const edits = priceEditsOf(ledger);
  for (const id of Object.keys(edits)) {
    if (market.prices.has(id as AssetId)) {
      market.prices.set(id as AssetId, fundSeries(store, ledger, id as AssetId));
    }
  }
  // Each benchmark is measured in its own currency. An index whose prices have not arrived yet is left out.
  const index = (id: string, en: string, tr: string, symbol: string): Benchmark[] => {
    const closes = store.points(closesOf(symbol));
    return closes.length === 0 ? [] : [{ id, names: { en, tr }, ccy: 'USD', series: totalReturn(screened(series('step', closes), LIMITS.US, store.points(splitsOf(symbol))).points, store.points(dividendsOf(symbol)), store.points(splitsOf(symbol))) }];
  };
  const benchmarks: Benchmark[] = [
    { id: 'cpi', names: { en: 'Turkish inflation', tr: 'TÜFE' }, ccy: home, series: cpiSeries },
    ...(usCpiSeries.points.length > 1 ? [{ id: 'uscpi', names: { en: 'US CPI', tr: 'ABD TÜFE' }, ccy: 'USD', series: usCpiSeries }] : []),
    ...index('spx', 'S&P 500', 'S&P 500', 'SPY'),
    ...index('ndx', 'Nasdaq 100', 'Nasdaq 100', 'QQQ'),
    { id: 'gold', names: { en: 'Gold', tr: 'Altın' }, ccy: home, series: market.prices.get('GOLD:GAUTRY' as AssetId)! },
    { id: 'usd', names: { en: 'Dollars', tr: 'Dolar' }, ccy: 'USD', series: FLAT },
    { id: 'bist', names: { en: 'BIST 100', tr: 'BIST 100' }, ccy: home, series: screened(series('step', store.points(BIST_100)), LIMITS.BIST) },
    { id: 'deposit', names: { en: 'Money market fund', tr: 'Para piyasası fonu' }, ccy: home, series: fundSeries(store, ledger, seriesOf(MONEY_MARKET) as AssetId) },
    ...index('usmoney', 'Dollar money market', 'Dolar para piyasası', DOLLAR_MONEY_MARKET),
  ];
  const reports = PERIODS.map((p) => buildReport(assets, txns, market, benchmarks, p, today, profile));
  const convert = converter(fx, home);
  const held = positions(assets, txns, convert, display, splits, today, (id) => splitBasis(market.prices.get(id), today));
  const rate = (ccy: string) => {
    const { bid, ask } = at(fx[ccy], today);
    return { bid, ask };
  };
  const byId = new Map(assets.map((a) => [a.id, a]));
  const foreignCash = (a: Asset) => a.market === 'CASH' && a.quote !== home;
  const tickerOf = (a: Asset) => ({
    ticker: foreignCash(a) ? `${a.quote}${home}` : a.symbol,
    ...(a.market === 'DEPOSIT' ? { label: { en: a.names.en.split(' · ')[0], tr: a.names.tr.split(' · ')[0] } } : {}),
  });
  const latest = reports[0];
  const periods = {} as View['periods'];
  for (const r of reports) {
    periods[r.period] = {
      chart: r.chart,
      returns: r.returns,
      benchmarks: r.benchmarks,
      holdings: Object.fromEntries(r.holdings.map((h) => [h.assetId, h.returns])),
      moved: r.moved.map((m) => (m.assetId === null ? { ...FEES_ROW, gain: m.gain } : { id: m.assetId, ...tickerOf(byId.get(m.assetId)!), gain: m.gain })),
    };
  }

  const editedDay = (id: AssetId) => {
    const day = market.prices.get(id)?.points.filter((p) => p.day <= today).at(-1)?.day;
    const all = Object.entries(edits[id] ?? {}).map(([d, price]) => ({ day: d, price })).sort((a, b) => (a.day < b.day ? 1 : -1));
    return all.length === 0 ? {} : { priceEdits: all, ...(day && edits[id]?.[day] !== undefined ? { priceEdit: day } : {}) };
  };
  const holdings: HoldingView[] = latest.holdings.map((h) => {
      const a = byId.get(h.assetId)!;
      const p = held.get(a.id);
      const money = (v: number) => inEach(display, (c) => convert(v, a.quote, c, today));
      return {
        id: a.id,
        ...tickerOf(a),
        names: a.market === 'DEPOSIT' ? { en: a.names.en.split(' · ').slice(1).join(' · '), tr: a.names.tr.split(' · ').slice(1).join(' · ') } : a.names,
        cls: CLASS_OF[a.market] ?? 'fx',
        unit: a.unit,
        quote: a.quote,
        qty: h.qty,
        bid: money(h.bid),
        ask: money(h.ask),
        ...(foreignCash(a) ? { pair: rate(a.quote) } : {}),
        value: h.value,
        costBasis: a.market === 'CASH' ? null : (p?.costBasis ?? null),
        avgCost: a.market === 'DEPOSIT' || a.market === 'CASH' ? null : (p?.avgCost ?? null),
        firstBought: a.market === 'CASH' ? null : (p?.firstBought ?? null),
        // Foreign cash moves with the TCMB rate that prices it.
        source: a.market === 'CASH' ? (foreignCash(a) ? tcmb.id : null) : pricing(a).source,
        ...editedDay(a.id),
        trades: p?.trades ?? [],
      };
    });

  const suspects = assets.flatMap((a) => {
    const s = market.prices.get(a.id);
    const kept = s?.points.at(-1);
    return s?.held && kept && held.get(a.id)?.lots.length ? [{ ticker: a.symbol, day: s.held.day, price: s.held.bid, kept: kept.bid, ccy: a.quote }] : [];
  });
  const sum = (sales: SaleView[]) => inEach(display, (c) => sales.reduce((total, x) => total + x.gain[c], 0));
  const sold = [...held].filter(([, p]) => p.sales.length > 0).map(([id, p]) => ({ id, sales: p.sales, trades: p.trades, a: byId.get(id) }));
  const everySale = sold.flatMap((x) => x.sales);
  const realized = {
    total: sum(everySale),
    fees: inEach(display, (c) => txns.reduce((total, t) => (t.kind === 'buy' || t.kind === 'sell' ? total + convert(t.fee, t.ccy, c, t.day) : total), 0)),
    byYear: [...new Set(everySale.map((x) => x.day.slice(0, 4)))].sort().reverse().map((year) => ({ year, gain: sum(everySale.filter((x) => x.day.startsWith(year))) })),
    assets: sold
      .map((x) => ({ id: x.id, ticker: x.a?.symbol ?? x.id, names: x.a?.names ?? { en: x.id, tr: x.id }, sales: [...x.sales].reverse(), trades: x.trades }))
      .sort((p, q) => (p.sales[0].day < q.sales[0].day ? 1 : -1)),
  };

  return {
    version: VIEW_VERSION,
    today,
    sample: false,
    home,
    display,
    fx: Object.fromEntries(Object.keys(fx).map((c) => [c, rate(c)])),
    value: latest.value,
    holdings,
    realized,
    order: orderOf(ledger),
    suspects,
    risks: risksOf(holdings, home, limitsOf(ledger)),
    limits: limitsOf(ledger),
    targets: targetsOf(ledger),
    allocation: allocationOf(holdings, targetsOf(ledger), home, display),
    ui: uiOf(ledger),
    unpriced: latest.unpriced,
    periods,
    sources: [...FEEDS, quotes].map((f) => {
      const { id, names, state, asOf, fetchedAt, error } = stateOf(f, store.source(f.id), now, today);
      return { id, names, state, asOf, fetchedAt, error };
    }),
  };
}
