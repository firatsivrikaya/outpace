import type { Ledger, MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, CASH_ASSETS, PERIODS, US_MARKETS, cashOf, parseAssetId, parseCcy, parseDay, parseTxn, todayIn, type Asset, type AssetId, type Day, type Profile, type Txn } from './domain.ts';
import { bist, bistSplitsOf } from './feeds/bist.ts';
import { crypto } from './feeds/crypto.ts';
import { alpaca, catalog, closesOf, dividendsOf, quotes, splitsOf } from './feeds/alpaca.ts';
import { cpi, US_CPI_SERIES, usCpi, CPI_SERIES } from './feeds/cpi.ts';
import { refresh, stateOf, type Feed, type Need } from './feeds/feed.ts';
import { binance, goldSeries, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES, tcmb } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import { buildReport, grownBy, inEach, positions, windowOf, type Benchmark } from './report.ts';
import { accrual, depositAsset, expand } from './ledger.ts';
import type { AssetView, ClassId, EntryView, HoldingView, Order, View } from '../shared/view.ts';
import { converter, type FxSeries } from './money.ts';
import { at, FLAT, series, totalReturn, type Series } from './series.ts';

export const FEEDS: Feed[] = [tefas, tcmb, binance, cpi, usCpi, alpaca, bist, crypto];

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

const pricing = (a: Asset) => PRICES[a.priceSeries] ?? PRICES[a.market];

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

// A ledger restored without its price file still knows what it holds. It shows as unpriced until prices return.
function lostAsset(id: AssetId): Asset[] {
  const [market, symbol] = id.split(':');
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

const splitsFor = (store: MarketDb, market: string, symbol: string) =>
  US_MARKETS.includes(market) ? store.points(splitsOf(symbol)) : market === 'BIST' ? store.points(bistSplitsOf(symbol)) : [];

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
    return closes.length === 0 ? [] : [{ id, names: { en, tr }, ccy: 'USD', series: totalReturn(closes, store.points(dividendsOf(symbol)), store.points(splitsOf(symbol))) }];
  };
  const benchmarks: Benchmark[] = [
    { id: 'cpi', names: { en: 'Turkish CPI', tr: 'TÜFE' }, ccy: home, series: cpiSeries },
    ...(usCpiSeries.points.length > 1 ? [{ id: 'uscpi', names: { en: 'US CPI', tr: 'ABD TÜFE' }, ccy: 'USD', series: usCpiSeries }] : []),
    ...index('spx', 'S&P 500', 'S&P 500', 'SPY'),
    ...index('ndx', 'Nasdaq 100', 'Nasdaq 100', 'QQQ'),
  ];
  const reports = PERIODS.map((p) => buildReport(assets, txns, market, benchmarks, p, today, profile));
  const convert = converter(fx, home);
  const held = positions(assets, txns, convert, display, splits, today);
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
        // Cash keeps the pair ticker people know it by.
        ticker: foreignCash(a) ? `${a.quote}${home}` : a.symbol,
        ...(a.market === 'DEPOSIT' ? { label: { en: a.names.en.split(' · ')[0], tr: a.names.tr.split(' · ')[0] } } : {}),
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

  return {
    today,
    sample: false,
    home,
    display,
    fx: Object.fromEntries(Object.keys(fx).map((c) => [c, rate(c)])),
    value: latest.value,
    costBasis: inEach(display, (c) => holdings.reduce((t, h) => t + (h.costBasis ?? h.value)[c], 0)),
    holdings,
    order: orderOf(ledger),
    unpriced: latest.unpriced,
    periods,
    sources: [...FEEDS, quotes].map((f) => {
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
const priceEditsOf = (ledger: Ledger) => ledger.pref<Record<string, Record<string, number>>>('prices', {});

// TEFAS's prices with the user's corrections on the days they made them, so the next published price takes over.
function fundSeries(store: MarketDb, ledger: Ledger, asset: AssetId) {
  const edits = priceEditsOf(ledger)[asset] ?? {};
  return series('step', [...store.points(asset).filter((p) => edits[p.day] === undefined), ...Object.entries(edits).map(([day, bid]) => ({ day: parseDay(day), bid }))]);
}

// The price a day uses, corrections included. Null before the fund's first price.
export function priceOn(market: MarketDb, ledger: Ledger, asset: AssetId, day: Day) {
  const known = fundSeries(market, ledger, asset);
  return known.points.some((p) => p.day <= day) ? at(known, day).bid : null;
}

const fundOf = (body: Record<string, unknown>) => {
  const asset = parseAssetId(String(body.asset));
  const day = parseDay(String(body.day));
  checkDay(day);
  if (!asset.startsWith('TEFAS:')) {
    throw new Error('Only a fund\'s price can be corrected');
  }
  return { asset, day };
};

export function setPrice(ledger: Ledger, body: Record<string, unknown>) {
  const { asset, day } = fundOf(body);
  const { price } = body;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    throw new Error('A price is above zero');
  }
  const edits = priceEditsOf(ledger);
  ledger.setPref('prices', { ...edits, [asset]: { ...edits[asset], [day]: price } });
}

export function clearPrice(ledger: Ledger, body: Record<string, unknown>) {
  const { asset, day } = fundOf(body);
  const edits = priceEditsOf(ledger);
  const days = { ...edits[asset] };
  delete days[day];
  ledger.setPref('prices', { ...edits, [asset]: days });
}

// Units held at the end of a day, grown through any splits.
function heldOn(market: MarketDb, txns: Txn[], asset: AssetId, day: Day) {
  const [m, symbol] = asset.split(':');
  const splits = splitsFor(market, m, symbol);
  return txns
    .flatMap(expand)
    .reduce((q, p) => (p.day <= day && p.account.kind === 'holding' && p.account.of === asset ? q + p.qty * grownBy(splits, p.day, day) : q), 0);
}

const OLDEST = '2005-01-01';
const CREATED_ON_USE = ['TEFAS', 'BIST'];
// Fractional shares add up to a little float noise.
const UNITS_SLACK = 1e-6;
const CURRENCIES = CASH_ASSETS.map((a) => a.quote);

// No rates or inflation reach further back, and nothing can have happened after today.
function checkDay(day: Day) {
  if (day < OLDEST || day > todayIn()) {
    throw new Error(`A date has to be between ${OLDEST} and today`);
  }
}

function checkCcy(ccy: string) {
  if (!CURRENCIES.includes(ccy)) {
    throw new Error(`${ccy} isn't a currency Outpace has rates for`);
  }
}

// Every sale in the history must still have had something to sell. Debts of cash are allowed: they mean a deposit
// hasn't been entered yet.
function checkHoldings(market: MarketDb, txns: Txn[], assets: (string | null | undefined)[]) {
  for (const asset of new Set(assets)) {
    if (!asset || asset.startsWith('CASH:')) {
      continue;
    }
    for (const sale of txns.filter((x) => x.kind === 'sell' && x.asset === asset)) {
      if (heldOn(market, txns, asset as AssetId, sale.day) < -UNITS_SLACK) {
        throw new Error(`That would leave your ${sale.day} sale of ${asset.split(':')[1]} with too little to sell`);
      }
    }
  }
}

const assetOf = (t: Txn) => ('asset' in t ? t.asset : null);

// What every new entry must satisfy, against the history without it. Nothing is written here.
function checkEntry(market: MarketDb, t: Txn, others: Txn[]) {
  checkDay(t.day);
  checkCcy(t.ccy);
  if (t.kind === 'convert') {
    checkCcy(t.from);
  }
  const asset = assetOf(t);
  if (asset && !isKnown(market, asset) && !CREATED_ON_USE.includes(asset.split(':')[0])) {
    throw new Error(`Unknown asset ${asset}`);
  }
  if (t.kind === 'sell') {
    const held = heldOn(market, others, t.asset, t.day);
    if (t.qty > held + UNITS_SLACK) {
      throw new Error(`You held ${Number(held.toFixed(6))} ${t.asset.split(':')[1]} on that day, so you can't sell ${t.qty}`);
    }
  }
  checkHoldings(market, [...others, t], [asset]);
}

const isKnown = (market: MarketDb, id: AssetId) => BUILT_IN_ASSETS.some((a) => a.id === id) || market.asset(id) !== null;

// Funds and BIST stocks have no list here, so a code becomes an asset the first time it's used.
function ensureAsset(market: MarketDb, t: Txn) {
  const asset = assetOf(t);
  if (asset && !isKnown(market, asset)) {
    const [m, symbol] = asset.split(':');
    market.putAsset({ id: asset, market: m, symbol, quote: 'TRY', unit: 'share', names: { en: symbol, tr: symbol }, priceSeries: asset });
  }
}

export function addEntry(market: MarketDb, ledger: Ledger, body: Record<string, unknown>, id: string) {
  const t = parseTxn({ ...body, id, broker: 'manual' });
  checkEntry(market, t, ledger.transactions());
  ensureAsset(market, t);
  ledger.record(t);
  return t;
}

// An edit supersedes the entry, so it keeps its broker and the old version stays in the file.
export function editEntry(market: MarketDb, ledger: Ledger, oldId: string, body: Record<string, unknown>, id: string) {
  const txns = ledger.transactions();
  const old = txns.find((x) => x.id === oldId);
  if (!old) {
    throw new Error('That entry no longer exists');
  }
  const t = parseTxn({ ...body, id, broker: old.broker });
  const others = txns.filter((x) => x.id !== oldId);
  checkEntry(market, t, others);
  checkHoldings(market, [...others, t], [assetOf(old)]);
  ensureAsset(market, t);
  ledger.record(t, oldId);
  return t;
}

export function removeEntry(market: MarketDb, ledger: Ledger, id: string) {
  const txns = ledger.transactions();
  const old = txns.find((x) => x.id === id);
  if (!old) {
    throw new Error('That entry no longer exists');
  }
  checkHoldings(market, txns.filter((x) => x.id !== id), [assetOf(old)]);
  ledger.remove(id);
}

export const orderOf = (ledger: Ledger) => ledger.pref<Order>('order', { classes: [], holdings: [] });

export function setOrder(ledger: Ledger, body: unknown) {
  const { classes, holdings } = body as Partial<Order>;
  const ids = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (!ids(classes) || !ids(holdings)) {
    throw new Error('Not an order');
  }
  ledger.setPref('order', { classes, holdings });
}

// "I have this much": the difference from the ledger becomes money in or out on that day, never a gain or loss. A
// fund works the same way, for money that sits in one until it's spent, at the day's price.
export function setBalance(market: MarketDb, ledger: Ledger, body: Record<string, unknown>, id: string) {
  const day = parseDay(String(body.day));
  checkDay(day);
  const target = body.units ?? body.amount;
  if (typeof target !== 'number' || !Number.isFinite(target) || target < 0) {
    throw new Error('A balance is zero or more');
  }
  const txns = ledger.transactions();
  const record = (fields: Record<string, unknown>) => {
    const t = parseTxn({ id, day, broker: 'manual', ...fields });
    checkEntry(market, t, txns);
    ensureAsset(market, t);
    ledger.record(t);
    return t;
  };
  if (typeof body.asset === 'string') {
    const asset = parseAssetId(body.asset);
    if (!asset.startsWith('TEFAS:')) {
      throw new Error('Only funds and cash take a balance');
    }
    const { bid: price } = at(fundSeries(market, ledger, asset), day);
    const difference = (body.units === undefined ? target / price : target) - heldOn(market, txns, asset, day);
    if (Math.abs(difference * price) < 0.005) {
      return null;
    }
    return record({ kind: difference > 0 ? 'buy' : 'sell', ccy: 'TRY', asset, qty: Math.abs(difference), price, fee: 0, funding: 'external' });
  }
  const ccy = parseCcy(String(body.ccy));
  checkCcy(ccy);
  const difference = target - heldOn(market, txns, cashOf(ccy), day);
  if (Math.abs(difference) < 0.005) {
    return null;
  }
  return record({ kind: difference > 0 ? 'deposit' : 'withdraw', ccy, amount: Math.abs(difference) });
}
