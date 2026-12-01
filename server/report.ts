import { benchmarkRows, chartOf, type Benchmark, type Portfolio } from './benchmarks.ts';
import { addDays, addMonths, inEach, msOfDay, type Asset, type AssetId, type Ccy, type Day, type Period, type Profile, type Txn } from './domain.ts';
import { expand, inside, type Posting, type Scope } from './ledger.ts';
import { converter, type FxSeries } from './money.ts';
import { shadow, yearlyReturn, type Flow } from './outpace.ts';
import { DUST, exactQty, grownBetween, grownBy, positions, splitBasis, type Position, type Splits } from './positions.ts';
import { dayReturn } from './returns.ts';
import { at, FLAT, pricedDay, type Series } from './series.ts';
import type { Measured, Money } from '../shared/view.ts';

export interface Market {
  prices: Map<AssetId, Series>;
  splits?: Splits;
  fx: FxSeries;
  cpi: Series;
  usCpi?: Series;
}

export function windowOf(period: Period, today: Day, txns: Txn[]): { t0: Day; t1: Day } {
  const first = txns.reduce<Day | null>((min, t) => (min === null || t.day < min ? t.day : min), null);
  const t0 = {
    d: () => addDays(today, -1),
    w: () => addDays(today, -7),
    m: () => addMonths(today, -1),
    ytd: () => `${Number(today.slice(0, 4)) - 1}-12-31` as Day,
    y: () => addMonths(today, -12),
    all: () => (first ? addDays(first, -1) : today),
  }[period]();
  return { t0, t1: today };
}

const all: Scope = null;

// Crypto and gold have a price every day, weekends included, and cash and deposits change by the calendar, so none
// of them says whether today's prices have arrived.
const EVERY_DAY = new Set(['CRYPTO', 'GOLD', 'CASH', 'DEPOSIT']);

// Until a day's first price arrives, and over a weekend, today looks like yesterday. Today then shows the move of
// the last day that had prices, as brokers do before the open.
function lastPricedDay(assets: Asset[], postings: Posting[], market: Market, today: Day) {
  const held = (id: AssetId) => postings.reduce((q, p) => (p.account.kind === 'holding' && p.account.of === id && p.day <= today ? q + p.qty : q), 0) >= DUST;
  const days = assets.filter((a) => !EVERY_DAY.has(a.market) && held(a.id)).map((a) => pricedDay(market.prices.get(a.id)!, today));
  return days.reduce((last, day) => (day > last ? day : last), days.length > 0 ? days[0] : today);
}

type Posted = Posting & { entry: string };

// A report asks for the same quantities and values thousands of times over, so each is worked out once.
const remembered = <Args extends (string | readonly string[] | null)[], T>(work: (...args: Args) => T) => {
  const known = new Map<string, T>();
  return (...args: Args) => {
    const key = args.join('|');
    if (!known.has(key)) {
      known.set(key, work(...args));
    }
    return known.get(key)!;
  };
};

function holdingPostings(postings: Posted[]) {
  const byHolding = new Map<AssetId, Posted[]>();
  for (const p of postings) {
    if (p.account.kind === 'holding') {
      const list = byHolding.get(p.account.of) ?? [];
      list.push(p);
      byHolding.set(p.account.of, list);
    }
  }
  return byHolding;
}

function dayMoves(postings: Posted[], amountOf: (p: Posted) => number) {
  const entries = new Map<string, { day: Day; net: number; fees: number }>();
  for (const p of postings) {
    const amount = amountOf(p);
    const entry = entries.get(`${p.entry}|${p.day}`) ?? { day: p.day, net: 0, fees: 0 };
    entry.net += amount;
    entry.fees += p.account.kind === 'expense' ? amount : 0;
    entries.set(`${p.entry}|${p.day}`, entry);
  }
  const days = new Map<Day, { cameIn: number; wentOut: number; fees: number }>();
  for (const { day, net, fees } of entries.values()) {
    const total = days.get(day) ?? { cameIn: 0, wentOut: 0, fees: 0 };
    total.cameIn += Math.max(net, 0);
    total.wentOut += Math.max(-net, 0);
    total.fees += net > 0 ? fees : 0;
    days.set(day, total);
  }
  return new Map([...days].filter(([, m]) => m.cameIn > 0 || m.wentOut > 0));
}

const inForAYear = (flows: Flow[], t1: Day) => {
  const added = flows.filter((f) => f.amount > 0);
  const money = added.reduce((sum, f) => sum + f.amount, 0);
  const years = added.reduce((sum, f) => sum + (f.amount * (msOfDay(t1) - msOfDay(f.day))) / (365 * 86_400_000), 0);
  return money > 0 && years / money >= 1;
};

type Book = ReturnType<typeof openBook>;

function openBook(assets: Asset[], txns: Txn[], market: Market, period: Period, today: Day, { home, display }: Profile) {
  const { t0: start, t1 } = windowOf(period, today, txns);
  const convert = converter(market.fx, home);
  // A holding with no price at all stays out of everything, the money that bought it included, or it reads as a loss.
  const priced = (id: AssetId) => (market.prices.get(id)?.points[0]?.day ?? '9999') <= t1;
  const counted = txns.filter((t) => !('asset' in t) || !t.asset || priced(t.asset));
  const postings = counted.flatMap((t) => expand(t).map((p) => ({ ...p, entry: t.id })));
  const t0 = period === 'd' ? addDays(lastPricedDay(assets.filter((a) => priced(a.id)), postings, market, t1), -1) : start;
  const inWindow = postings.filter((p) => p.day > t0 && p.day <= t1);
  // Before a price history starts, as with a fund older than TEFAS's five years, its first price is the best known.
  const quote = (a: Asset, day: Day) => {
    const s = market.prices.get(a.id)!;
    return at(s, day < s.points[0].day ? s.points[0].day : day);
  };
  // A stock can be held before any price arrives. It stays out of the totals, and the view says so.
  const hasPrice = (a: Asset) => priced(a.id);

  // A yardstick that starts after the first thing it would be compared with can't measure it. Its column stays empty
  // rather than failing the whole view.
  const firstMoney = txns.reduce((min, t) => (t.day < min ? t.day : min), t1);
  const firstDay = t0 > firstMoney ? t0 : firstMoney;
  // A yearly rate from less than a year of history would be a guess at the rest of it.
  const reaches = (s: Series | undefined): s is Series => s !== undefined && s.points.length > (s.mode === 'cpi' ? 1 : 0) && s.points[0].day <= firstDay;

  const byHolding = holdingPostings(postings);
  const qtyOn = remembered((id: AssetId, day: Day) => {
    const basis = splitBasis(market.prices.get(id), day);
    const splits = market.splits?.get(id);
    return (byHolding.get(id) ?? []).reduce((q, p) => (p.day <= day ? q + p.qty * grownBetween(splits, p.day, basis) : q), 0);
  });

  const assetsIn = (scope: Scope) => assets.filter((a) => scope === null || (typeof scope === 'string' ? a.id === scope : scope.includes(a.id)));
  const valueOf = remembered((scope: Scope, day: Day, ccy: Ccy) =>
    assetsIn(scope).reduce((sum, a) => {
      const q = qtyOn(a.id, day);
      return Math.abs(q) < DUST || !hasPrice(a) ? sum : sum + convert(q * quote(a, day).bid, a.quote, ccy, day);
    }, 0),
  );

  const crossing = (scope: Scope) => inWindow.filter((p) => inside(scope, p.account));
  const flowsOf = remembered((scope: Scope, ccy: Ccy): Flow[] => crossing(scope).map((p) => ({ day: p.day, amount: convert(p.amount, p.ccy, ccy, p.day) })));
  const movesOf = remembered((scope: Scope, ccy: Ccy) => dayMoves(crossing(scope), (p) => convert(p.amount, p.ccy, ccy, p.day)));

  const holdingsFromValuedAt = remembered((scope: Scope, from: Day, to: Day, ccy: Ccy) =>
    assetsIn(scope).reduce((sum, a) => {
      const q = qtyOn(a.id, from);
      if (q < DUST || !hasPrice(a)) {
        return sum;
      }
      const k = grownBy(market.splits?.get(a.id), pricedDay(market.prices.get(a.id)!, from), pricedDay(market.prices.get(a.id)!, to));
      return sum + convert(q * k * quote(a, to).bid, a.quote, ccy, to);
    }, 0),
  );

  const cash = assets.filter((a) => a.market === 'CASH');
  const depositsNotEnteredOn = (day: Day, ccy: Ccy) => cash.reduce((sum, a) => sum + convert(Math.max(-qtyOn(a.id, day), 0), a.quote, ccy, day), 0);
  const depositsMissedBetween = (before: Day, day: Day, ccy: Ccy) =>
    cash.reduce((sum, a) => sum + convert(Math.max(-qtyOn(a.id, day), 0) - Math.max(-qtyOn(a.id, before), 0), a.quote, ccy, day), 0);
  const cashDays = [...new Set(inWindow.filter((p) => p.account.kind === 'holding' && p.account.of.startsWith('CASH:')).map((p) => p.day))];

  const generalFees = inWindow.filter((p) => p.account.kind === 'expense' && p.account.of === null);

  const held = period === 'all' ? positions(assets, counted, convert, [...new Set<Ccy>([home, 'USD', ...display])], market.splits, t1, (id) => splitBasis(market.prices.get(id), t1)) : new Map<AssetId, Position>();

  const yearLong = inForAYear(flowsOf(all, home), t1);
  return { period, t0, t1, firstDay, home, display, assets, market, convert, priced, reaches, quote, hasPrice, qtyOn, valueOf, flowsOf, movesOf, holdingsFromValuedAt, depositsNotEnteredOn, depositsMissedBetween, cashDays, generalFees, held, yearLong };
}

// The value at both ends and the money that crossed the scope's boundary between them, in one currency,
// against one series.
function against({ t0, t1, valueOf, flowsOf }: Book, scope: Scope, ccy: Ccy, s: Series) {
  const worth = shadow(flowsOf(scope, ccy), valueOf(scope, t0, ccy), t0, t1, s);
  return { worth, gain: valueOf(scope, t1, ccy) - worth };
}

function mostAtWork({ flowsOf, cashDays, depositsNotEnteredOn }: Book, ccy: Ccy) {
  const flows = [...flowsOf(all, ccy)].sort((a, b) => (a.day < b.day ? -1 : 1));
  const days = [...new Set([...flows.map((f) => f.day), ...cashDays])].sort();
  return days.reduce((most, day) => Math.max(most, flows.reduce((sum, f) => (f.day <= day ? sum + f.amount : sum), 0) + depositsNotEnteredOn(day, ccy)), 0);
}

function gainOnMostAtWork(book: Book, gain: number, worth: number, ccy: Ccy) {
  const most = mostAtWork(book, ccy);
  const moneyIn = book.flowsOf(all, ccy).reduce((sum, f) => sum + f.amount, 0);
  const mostGrownByYardstick = most + worth - moneyIn;
  return most > 0 ? Math.max(gain / mostGrownByYardstick, -1) : null;
}

function timeWeighted({ t0, t1, home, valueOf, movesOf, holdingsFromValuedAt, depositsNotEnteredOn, depositsMissedBetween, cashDays }: Book, scope: Scope, ccy: Ccy, s: Series) {
  const moves = movesOf(scope, ccy);
  const owed = (day: Day, c = ccy) => (scope === null ? depositsNotEnteredOn(day, c) : 0);
  const at0 = (day: Day, c = ccy) => valueOf(scope, day, c) + owed(day, c);
  const missed = (before: Day, day: Day) => (scope === null ? depositsMissedBetween(before, day, ccy) : 0);
  const debtDays = cashDays.filter((day) => missed(addDays(day, -1), day) !== 0);
  const moved = new Set([...moves.keys(), ...debtDays]);
  const marks = [...new Set([t0, ...[...moved].flatMap((day) => [addDays(day, -1), day]), t1])].filter((day) => day >= t0).sort();
  let grown: number | null = null;
  for (const [i, day] of marks.entries()) {
    if (i === 0) {
      continue;
    }
    const before = marks[i - 1];
    const { cameIn, wentOut, fees } = moves.get(day) ?? { cameIn: 0, wentOut: 0, fees: 0 };
    const newDebt = moved.has(day) ? missed(before, day) : 0;
    const start = at0(before);
    const money = {
      start,
      closing: at0(day),
      cameIn: Math.max(cameIn + newDebt, 0),
      wentOut: wentOut + Math.max(-cameIn - newDebt, 0),
      fees,
    };
    const firstMoney = start <= 0;
    const nothingToMeasure = money.cameIn <= DUST || money.closing + money.wentOut <= DUST;
    if (firstMoney && nothingToMeasure) {
      continue;
    }
    const carried = money.cameIn > 0 ? holdingsFromValuedAt(scope, before, day, ccy) : start;
    const inHome = { start: at0(before, home), carried: holdingsFromValuedAt(scope, before, day, home) };
    const yardstick = firstMoney ? 1 : at(s, day).bid / at(s, before).bid;
    grown = (grown ?? 1) * (dayReturn({ ...money, carried, inHome }) / yardstick);
  }
  return grown === null ? null : grown - 1;
}

// Only what has open lots. A cash balance below zero has none: it is a deposit nobody entered, not a purchase.
const bought = ({ held }: Book, ids: readonly AssetId[]) => ids.filter((id) => (held.get(id)?.lots.length ?? 0) > 0);
const lotsOf = ({ held }: Book, ids: readonly AssetId[]) => ids.flatMap((id) => held.get(id)?.lots ?? []);

// Since purchase, a holding is what brokers show: the open lots against what they cost.
function sinceBought(book: Book, ids: readonly AssetId[], ccy: Ccy, s: Series) {
  const owned = bought(book, ids);
  const cost = lotsOf(book, owned).reduce((sum, lot) => sum + lot.qty * lot.shown[ccy] * (at(s, book.t1).bid / at(s, lot.day).bid), 0);
  return cost > 0 ? book.valueOf(owned, book.t1, ccy) / cost - 1 : null;
}

// As a yearly rate: each open lot is money that went in on its day. Under a year it would be a guess.
function lotsPerYear(book: Book, ids: readonly AssetId[], ccy: Ccy, s: Series) {
  const owned = bought(book, ids);
  const flows = lotsOf(book, owned).map((lot) => ({ day: lot.day, amount: lot.qty * lot.shown[ccy] }));
  return inForAYear(flows, book.t1) ? yearlyReturn(flows, book.valueOf(owned, book.t1, ccy), book.t1, s) : null;
}

// Over a window, cash does what its currency did. Chaining it fails: a balance that keeps passing through zero
// has nothing to compound.
function currencyMove({ t0, t1, assets, convert }: Book, id: AssetId, ccy: Ccy, s: Series) {
  if (s.points[0].day > t0) {
    return null;
  }
  const quote = assets.find((a) => a.id === id)!.quote;
  return (convert(1, quote, ccy, t1) * at(s, t0).bid) / (convert(1, quote, ccy, t0) * at(s, t1).bid) - 1;
}

// Cash held together moves as its currencies did, each weighted by what it is worth now. A balance below zero weighs
// nothing, for the same reason it has no lots.
function windowReturn(book: Book, ids: readonly AssetId[], ccy: Ccy, s: Series) {
  if (!ids.every((id) => id.startsWith('CASH:'))) {
    return timeWeighted(book, ids, ccy, s);
  }
  if (ids.length === 1) {
    return currencyMove(book, ids[0], ccy, s);
  }
  const parts = ids.map((id) => ({ move: currencyMove(book, id, ccy, s), worth: book.valueOf(id, book.t1, ccy) })).filter((p) => p.worth > 0);
  const total = parts.reduce((sum, p) => sum + p.worth, 0);
  if (total <= 0 || parts.some((p) => p.move === null)) {
    return null;
  }
  return parts.reduce((sum, p) => sum + (p.move ?? 0) * p.worth, 0) / total;
}

function returnsOf(book: Book, scope: Scope) {
  const { period, t1, home, market, yearLong, reaches, valueOf, flowsOf } = book;
  const measure = (ccy: Ccy, s: Series): Measured => {
    const { gain, worth } = against(book, scope, ccy, s);
    if (scope !== null) {
      const ids = typeof scope === 'string' ? [scope] : scope;
      return period === 'all' ? { gain, ret: sinceBought(book, ids, ccy, s), perYear: lotsPerYear(book, ids, ccy, s) } : { gain, ret: windowReturn(book, ids, ccy, s) };
    }
    const chained = { gain, ret: timeWeighted(book, scope, ccy, s) };
    if (period !== 'all') {
      return chained;
    }
    if (yearLong) {
      return { ...chained, perYear: yearlyReturn(flowsOf(scope, ccy), valueOf(scope, t1, ccy), t1, s) };
    }
    return { gain, ret: gainOnMostAtWork(book, gain, worth, ccy) };
  };
  const afterInflation = (ccy: Ccy, s: Series | undefined) => (reaches(s) ? { ...measure(ccy, s), estimated: at(s, t1).estimated } : { ret: null, gain: 0, estimated: true });
  return { home: measure(home, FLAT), usd: measure('USD', FLAT), real: afterInflation(home, market.cpi), realUsd: afterInflation('USD', market.usCpi) };
}

const unpricedSymbols = (txns: Txn[], priced: (id: AssetId) => boolean) =>
  [...new Set(txns.flatMap((t) => ('asset' in t && t.asset && !priced(t.asset) ? [t.asset] : [])))]
    .filter((id) => Math.abs(txns.filter((t) => 'asset' in t && t.asset === id).flatMap(expand).reduce((q, p) => (p.account.kind === 'holding' && p.account.of === id ? q + p.qty : q), 0)) >= DUST)
    .map((id) => id.split(':')[1]);

// `groupOf` sorts the holdings into groups, and each group gets returns of its own.
export function buildReport<G extends string = never>(
  assets: Asset[],
  txns: Txn[],
  market: Market,
  benchmarks: Benchmark[],
  period: Period,
  today: Day,
  profile: Profile,
  groupOf?: (a: Asset) => G,
) {
  const book = openBook(assets, txns, market, period, today, profile);
  const { t0, t1, firstDay, home, display, yearLong, convert, reaches, quote, hasPrice, qtyOn, valueOf, flowsOf, generalFees } = book;
  const portfolio: Portfolio = {
    period,
    t0,
    t1,
    firstDay,
    display,
    yearLong,
    convert,
    reaches,
    valueOn: (day, ccy) => valueOf(all, day, ccy),
    flowsIn: (ccy) => flowsOf(all, ccy),
  };

  // Negative cash stays on the list: it means a deposit is missing, and hiding it would inflate the returns.
  const holdings = assets
    .filter((a) => Math.abs(qtyOn(a.id, t1)) >= DUST && hasPrice(a))
    .map((a) => {
      const qty = qtyOn(a.id, t1);
      const { bid, ask } = quote(a, t1);
      return {
        assetId: a.id,
        names: a.names,
        qty: exactQty(qty),
        bid,
        ask,
        value: inEach(display, (c) => convert(qty * bid, a.quote, c, t1)),
        returns: returnsOf(book, a.id),
      };
    });

  const members = new Map<G, AssetId[]>();
  for (const h of holdings) {
    const g = groupOf?.(assets.find((a) => a.id === h.assetId)!);
    if (g !== undefined) {
      members.set(g, [...(members.get(g) ?? []), h.assetId]);
    }
  }
  const groups = Object.fromEntries([...members].map(([g, ids]) => [g, returnsOf(book, ids)])) as Partial<Record<G, ReturnType<typeof returnsOf>>>;

  const moved: { assetId: AssetId | null; gain: Money }[] = assets
    .filter((a) => hasPrice(a) && (Math.abs(qtyOn(a.id, t0)) >= DUST || Math.abs(qtyOn(a.id, t1)) >= DUST || flowsOf(a.id, home).length > 0))
    .map((a) => ({ assetId: a.id, gain: inEach(display, (c) => against(book, a.id, c, FLAT).gain) }));
  if (generalFees.length > 0) {
    moved.push({ assetId: null, gain: inEach(display, (c) => -generalFees.reduce((sum, p) => sum + convert(p.amount, p.ccy, c, p.day), 0)) });
  }

  return {
    period,
    t0,
    t1,
    chart: chartOf(portfolio, benchmarks),
    value: inEach(display, (c) => valueOf(all, t1, c)),
    returns: returnsOf(book, all),
    benchmarks: benchmarkRows(portfolio, benchmarks),
    holdings,
    groups,
    moved,
    unpriced: unpricedSymbols(txns, book.priced),
  };
}
