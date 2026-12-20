import type { Benchmark } from './benchmarks.ts';
import type { Ledger, MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, CREATED_ON_USE, US_MARKETS, addDays, inEach, todayIn, type Asset, type AssetId, type Ccy, type Day, type Period, type Profile, type Txn } from './domain.ts';
import { DOLLAR_MONEY_MARKET, closesOf, dividendsOf, quotes, splitsOf } from './feeds/alpaca.ts';
import { BIST_100 } from './feeds/bist.ts';
import { CPI_SERIES, US_CPI_SERIES } from './feeds/cpi.ts';
import { stateOf } from './feeds/feed.ts';
import { tcmb } from './feeds/tcmb.ts';
import { MONEY_MARKET, seriesOf } from './feeds/tefas.ts';
import { accrual, depositAsset } from './ledger.ts';
import { converter, type Convert } from './money.ts';
import { positions, splitBasis, type Position, DUST } from './positions.ts';
import { fundSeries, fxOf, LIMITS, priceEditsOf, pricing, splitsFor } from './pricing.ts';
import { buildReport, type Market } from './report.ts';
import { limitsOf, orderOf, targetsOf, uiOf } from './entries.ts';
import { allocationOf, risksOf } from './risks.ts';
import { FEEDS } from './schedule.ts';
import { at, FLAT, screened, series, totalReturn, type Point, type Series } from './series.ts';
import { VIEW_VERSION } from '../shared/view.ts';
import type { ClassId, Cost, HoldingView, SaleView, View } from '../shared/view.ts';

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

const classOf = (a: Asset): ClassId => CLASS_OF[a.market] ?? 'fx';

const FEES_ROW = { id: 'fees', ticker: 'Fees', label: { en: 'Fees', tr: 'Ücretler' } };

// Only what the ledger touches: the catalog holds thousands of stocks nobody here owns.
function assetsOf(store: MarketDb, txns: Txn[]) {
  const touched = new Set(txns.flatMap((t) => ('asset' in t && t.asset ? [t.asset] : [])));
  return [
    ...BUILT_IN_ASSETS,
    ...[...touched].flatMap((id) => (BUILT_IN_ASSETS.some((a) => a.id === id) ? [] : (store.asset(id) ?? lostAsset(id)))),
    ...txns.filter((t) => t.kind === 'depositOpen').map(depositAsset),
  ];
}

// What the user paid or got per unit on each day they traded, in the asset's own currency.
function tradedAt(txns: Txn[], a: Asset): Point[] {
  const byDay = new Map<Day, number>();
  for (const t of txns) {
    if ((t.kind === 'buy' || t.kind === 'sell') && t.asset === a.id && t.ccy === a.quote && t.price > 0) {
      byDay.set(t.day, t.price);
    }
  }
  return [...byDay].map(([day, bid]) => ({ day, bid }));
}

function marketOf(store: MarketDb, assets: Asset[], txns: Txn[], edits: ReturnType<typeof priceEditsOf>) {
  const fx = fxOf(store);
  const prices = new Map<AssetId, Series>();
  // The days an asset is priced by the user's own trades.
  const own = new Map<AssetId, Set<Day>>();
  for (const a of assets) {
    const s = pricing(a).build(store, fx, a.priceSeries, edits[a.id]);
    prices.set(a.id, s);
    if (pricing(a).source === null) {
      continue;
    }
    // Before its source's history starts, or when the source has no price at all, an asset is worth what the user
    // traded it at. The source's first known price would read as a gain made on the day of the buy.
    const given = edits[a.id] ?? {};
    const sourceStarts = s.points.find((p) => given[p.day] === undefined)?.day;
    const traded = tradedAt(txns, a).filter((p) => (sourceStarts === undefined || p.day < sourceStarts) && given[p.day] === undefined);
    if (traded.length > 0) {
      own.set(a.id, new Set(traded.map((p) => p.day)));
      prices.set(a.id, { ...s, points: series('step', [...traded, ...s.points]).points });
    }
  }
  for (const t of txns.filter((x) => x.kind === 'depositOpen')) {
    prices.set(depositAsset(t).id, series('step', accrual(t)));
  }
  return {
    prices,
    own,
    splits: new Map(assets.map((a) => [a.id, splitsFor(store, a.market, a.symbol)])),
    fx,
    cpi: series('cpi', store.points(CPI_SERIES)),
    usCpi: series('cpi', store.points(US_CPI_SERIES)),
  };
}

type Prices = ReturnType<typeof marketOf>;

// Each benchmark is measured in its own currency. An index whose prices have not arrived yet is left out.
function indexBenchmark(store: MarketDb, id: string, en: string, tr: string, symbol: string): Benchmark[] {
  const closes = store.points(closesOf(symbol));
  if (closes.length === 0) {
    return [];
  }
  const splits = store.points(splitsOf(symbol));
  return [{ id, names: { en, tr }, ccy: 'USD', series: totalReturn(screened(series('step', closes), LIMITS.US, splits).points, store.points(dividendsOf(symbol)), splits) }];
}

function benchmarksOf(store: MarketDb, ledger: Ledger, market: Prices, home: Ccy): Benchmark[] {
  return [
    { id: 'cpi', names: { en: 'Turkish inflation', tr: 'TÜFE' }, ccy: home, series: market.cpi },
    ...(market.usCpi.points.length > 1 ? [{ id: 'uscpi', names: { en: 'US CPI', tr: 'ABD TÜFE' }, ccy: 'USD' as const, series: market.usCpi }] : []),
    ...indexBenchmark(store, 'spx', 'S&P 500', 'S&P 500', 'SPY'),
    ...indexBenchmark(store, 'ndx', 'Nasdaq 100', 'Nasdaq 100', 'QQQ'),
    { id: 'gold', names: { en: 'Gold', tr: 'Altın' }, ccy: home, series: market.prices.get('GOLD:GAUTRY' as AssetId)! },
    { id: 'usd', names: { en: 'Dollars', tr: 'Dolar' }, ccy: 'USD', series: FLAT },
    { id: 'bist', names: { en: 'BIST 100', tr: 'BIST 100' }, ccy: home, series: screened(series('step', store.points(BIST_100)), LIMITS.BIST) },
    { id: 'deposit', names: { en: 'Money market fund', tr: 'Para piyasası fonu' }, ccy: home, series: fundSeries(store, ledger, seriesOf(MONEY_MARKET) as AssetId) },
    ...indexBenchmark(store, 'usmoney', 'Dollar money market', 'Dolar para piyasası', DOLLAR_MONEY_MARKET),
  ];
}

interface Scene {
  home: Ccy;
  display: Ccy[];
  today: Day;
  convert: Convert;
  market: Market & Pick<Prices, 'own'>;
  byId: Map<AssetId, Asset>;
  held: Map<AssetId, Position>;
  edits: ReturnType<typeof priceEditsOf>;
}

const isForeignCash = (a: Asset, home: Ccy) => a.market === 'CASH' && a.quote !== home;

const tickerOf = (a: Asset, home: Ccy) => ({
  ticker: isForeignCash(a, home) ? `${a.quote}${home}` : a.symbol,
  ...(a.market === 'DEPOSIT' ? { label: { en: a.names.en.split(' · ')[0], tr: a.names.tr.split(' · ')[0] } } : {}),
});

function periodOf(r: ReturnType<typeof buildReport>, { home, byId, today }: Scene) {
  const closed = addDays(r.t0, 1);
  return {
    ...(r.chart ? { chart: r.chart } : {}),
    ...(r.period === 'd' && closed !== today ? { lastClose: closed } : {}),
    returns: r.returns,
    benchmarks: r.benchmarks,
    holdings: Object.fromEntries(r.holdings.map((h) => [h.assetId, h.returns])),
    classes: r.groups,
    moved: r.moved.map((m) => (m.assetId === null ? { ...FEES_ROW, gain: m.gain } : { id: m.assetId, ...tickerOf(byId.get(m.assetId)!, home), gain: m.gain })),
  };
}

function rateOn({ market, today }: Scene, ccy: Ccy) {
  const rates = market.fx[ccy];
  if (!rates) {
    return null;
  }
  const { bid, ask } = at(rates, today);
  return { bid, ask };
}

function editedDay({ market, edits, today }: Scene, id: AssetId) {
  const day = market.prices.get(id)?.points.filter((p) => p.day <= today).at(-1)?.day;
  const all = Object.entries(edits[id] ?? {}).map(([d, price]) => ({ day: d, price })).sort((a, b) => (a.day < b.day ? 1 : -1));
  const yours = day !== undefined && (edits[id]?.[day] !== undefined || market.own.get(id)?.has(day));
  return { ...(all.length > 0 ? { priceEdits: all } : {}), ...(yours ? { priceEdit: day } : {}) };
}

function costOf(a: Asset, p: Position | undefined): Cost {
  if (a.market === 'CASH' || !p?.firstBought) {
    return { kind: 'cash' };
  }
  const { costBasis: basis, firstBought } = p;
  return a.market === 'DEPOSIT' ? { kind: 'deposit', basis, firstBought } : { kind: 'position', basis, avg: p.avgCost, firstBought };
}

function holdingOf(h: ReturnType<typeof buildReport>['holdings'][number], scene: Scene): HoldingView {
  const { home, display, today, convert, byId, held } = scene;
  const a = byId.get(h.assetId)!;
  const p = held.get(a.id);
  const money = (v: number) => inEach(display, (c) => convert(v, a.quote, c, today));
  const foreignCash = isForeignCash(a, home);
  const pair = foreignCash ? rateOn(scene, a.quote) : null;
  return {
    id: a.id,
    ...tickerOf(a, home),
    names: a.market === 'DEPOSIT' ? { en: a.names.en.split(' · ').slice(1).join(' · '), tr: a.names.tr.split(' · ').slice(1).join(' · ') } : a.names,
    cls: classOf(a),
    unit: a.unit,
    quote: a.quote,
    qty: h.qty,
    bid: money(h.bid),
    ask: money(h.ask),
    ...(pair ? { pair } : {}),
    value: h.value,
    cost: costOf(a, p),
    // Foreign cash moves with the TCMB rate that prices it.
    source: a.market === 'CASH' ? (foreignCash ? tcmb.id : null) : pricing(a).source,
    ...editedDay(scene, a.id),
    trades: (p?.trades ?? []).map((t) => {
      const lot = p?.lots.find((l) => l.tradeId === t.id);
      return lot && lot.qty > DUST ? { ...t, open: { qty: lot.qty, cost: inEach(display, (c) => lot.qty * lot.shown[c]), value: money(lot.qty * h.bid) } } : t;
    }),
  };
}

function suspectsOf(assets: Asset[], { market, held }: Scene) {
  return assets.flatMap((a) => {
    const s = market.prices.get(a.id);
    const kept = s?.points.at(-1);
    return s?.held && kept && held.get(a.id)?.lots.length ? [{ ticker: a.symbol, day: s.held.day, price: s.held.bid, kept: kept.bid, ccy: a.quote }] : [];
  });
}

function realizedOf(txns: Txn[], { display, convert, held, byId }: Scene): View['realized'] {
  const sum = (sales: SaleView[]) => inEach(display, (c) => sales.reduce((total, x) => total + x.gain[c], 0));
  const sold = [...held].filter(([, p]) => p.sales.length > 0).map(([id, p]) => ({ id, sales: p.sales, trades: p.trades, a: byId.get(id) }));
  const everySale = sold.flatMap((x) => x.sales);
  return {
    total: sum(everySale),
    fees: inEach(display, (c) => txns.reduce((total, t) => (t.kind === 'buy' || t.kind === 'sell' ? total + convert(t.fee, t.ccy, c, t.day) : total), 0)),
    byYear: [...new Set(everySale.map((x) => x.day.slice(0, 4)))].sort().reverse().map((year) => ({ year, gain: sum(everySale.filter((x) => x.day.startsWith(year))) })),
    assets: sold
      .map((x) => ({ id: x.id, ticker: x.a?.symbol ?? x.id, names: x.a?.names ?? { en: x.id, tr: x.id }, sales: [...x.sales].reverse(), trades: x.trades }))
      .sort((p, q) => (p.sales[0].day < q.sales[0].day ? 1 : -1)),
  };
}

// Reads only what is stored; fetching is the scheduler's job, so a slow source never delays a request.
export function view(store: MarketDb, ledger: Ledger, profile: Profile, now = Date.now()): View {
  const { home, display } = profile;
  const txns = ledger.transactions();
  const today = todayIn(now);
  const assets = assetsOf(store, txns);
  const edits = priceEditsOf(ledger);
  const market = marketOf(store, assets, txns, edits);
  const benchmarks = benchmarksOf(store, ledger, market, home);
  const reportOf = (p: Period) => buildReport(assets, txns, market, benchmarks, p, today, profile, classOf);
  const latest = reportOf('d');
  const convert = converter(market.fx, home);
  const held = positions(assets, txns, convert, display, market.splits, today, (id) => splitBasis(market.prices.get(id), today));
  const scene: Scene = { home, display, today, convert, market, byId: new Map(assets.map((a) => [a.id, a])), held, edits };
  const periods: View['periods'] = {
    d: periodOf(latest, scene),
    w: periodOf(reportOf('w'), scene),
    m: periodOf(reportOf('m'), scene),
    ytd: periodOf(reportOf('ytd'), scene),
    y: periodOf(reportOf('y'), scene),
    all: periodOf(reportOf('all'), scene),
  };
  const holdings = latest.holdings.map((h) => holdingOf(h, scene));
  const limits = limitsOf(ledger);
  const targets = targetsOf(ledger);

  return {
    version: VIEW_VERSION,
    today,
    sample: false,
    home,
    display,
    value: latest.value,
    holdings,
    realized: realizedOf(txns, scene),
    order: orderOf(ledger),
    suspects: suspectsOf(assets, scene),
    risks: risksOf(holdings, home, limits),
    limits,
    targets,
    allocation: allocationOf(holdings, targets, home, display),
    ui: uiOf(ledger),
    unpriced: latest.unpriced,
    periods,
    sources: [...FEEDS, quotes].map((f) => stateOf(f, store.source(f.id), now, today)),
  };
}
