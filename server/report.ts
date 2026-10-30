import { addDays, addMonths, type Asset, type AssetId, type Ccy, type Day, type Period, type Profile, type Txn } from './domain.ts';
import { depositAsset, expand, inside, type Scope } from './ledger.ts';
import type { Money, Names, TradeView } from '../shared/view.ts';
import { converter, type Convert, type FxSeries } from './money.ts';
import { shadow, type Flow } from './outpace.ts';
import { at, FLAT, type Point, type Series } from './series.ts';

export interface Benchmark {
  id: string;
  names: Names;
  ccy: Ccy;
  series: Series;
}

// New shares per old on each ex-date. Entries keep the quantities traded and prices stay raw, so the holding
// grows here on the day the price drops.
export type Splits = Map<AssetId, Point[]>;
const grownBy = (splits: Point[] | undefined, from: Day, to: Day) =>
  (splits ?? []).reduce((k, s) => (s.day > from && s.day <= to ? k * s.bid : k), 1);

export interface Market {
  prices: Map<AssetId, Series>;
  splits?: Splits;
  fx: FxSeries;
  cpi: Series;
}

export interface Measured {
  ret: number | null;
  gain: number;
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

// Quantities below this are float dust left after selling or spending everything.
const DUST = 1e-9;

// One amount per display currency.
export const inEach = (display: Ccy[], f: (ccy: Ccy) => number): Money => Object.fromEntries(display.map((c) => [c, f(c)]));

export function buildReport(
  assets: Asset[],
  txns: Txn[],
  market: Market,
  benchmarks: Benchmark[],
  period: Period,
  today: Day,
  { home, display }: Profile,
) {
  const { t0, t1 } = windowOf(period, today, txns);
  const convert = converter(market.fx, home);
  const postings = txns.flatMap(expand);
  const quote = (a: Asset, day: Day) => at(market.prices.get(a.id)!, day);
  // A stock can be held before its first price arrives. It stays out of the totals, and the view says so.
  const hasPrice = (a: Asset, day: Day) => (market.prices.get(a.id)?.points[0]?.day ?? '9999') <= day;

  const qtyOn = (id: AssetId, day: Day) =>
    postings.reduce((q, p) => (p.day <= day && p.account.kind === 'holding' && p.account.of === id ? q + p.qty * grownBy(market.splits?.get(id), p.day, day) : q), 0);

  const valueOf = (scope: Scope, day: Day, ccy: Ccy) =>
    assets.reduce((sum, a) => {
      if (scope.kind === 'asset' && scope.id !== a.id) {
        return sum;
      }
      const q = qtyOn(a.id, day);
      return Math.abs(q) < DUST || !hasPrice(a, day) ? sum : sum + convert(q * quote(a, day).bid, a.quote, ccy, day);
    }, 0);

  // The value at both ends and the money that crossed the scope's boundary between them, in one currency,
  // against one series.
  const against = (scope: Scope, ccy: Ccy, s: Series) => {
    const flows: Flow[] = postings
      .filter((p) => p.day > t0 && p.day <= t1 && inside(scope, p.account))
      .map((p) => ({ day: p.day, amount: convert(p.amount, p.ccy, ccy, p.day) }));
    const v1 = valueOf(scope, t1, ccy);
    const worth = shadow(flows, valueOf(scope, t0, ccy), t0, t1, s);
    return { v1, worth, measured: { ret: worth > 0 ? v1 / worth - 1 : null, gain: v1 - worth } as Measured };
  };

  // What a holding did while it was held, chained from one day money moved to the next. Dividing by the money still
  // in fails for a position traded in and out: taking profits leaves almost nothing to divide by. Money in counts
  // from the start of its day and money out at the end, so selling everything doesn't divide by nothing either.
  const timeWeighted = (scope: Scope, ccy: Ccy, s: Series) => {
    const moved = postings.filter((p) => p.day > t0 && p.day <= t1 && inside(scope, p.account));
    const days = new Set(moved.map((p) => p.day));
    const marks = [...new Set([t0, ...[...days].flatMap((day) => [addDays(day, -1), day]), t1])].filter((day) => day >= t0).sort();
    let grown: number | null = null;
    for (const [i, day] of marks.entries()) {
      if (i === 0) {
        continue;
      }
      const before = marks[i - 1];
      const net = moved.filter((p) => p.day === day).reduce((sum, p) => sum + convert(p.amount, p.ccy, ccy, day), 0);
      const cameIn = Math.max(net, 0);
      const wentOut = Math.max(-net, 0);
      const start = valueOf(scope, before, ccy);
      if (start + cameIn > 0) {
        // Money arriving today has no earlier day for the yardstick to grow over.
        const yardstick = start > 0 ? at(s, day).bid / at(s, before).bid : 1;
        grown = (grown ?? 1) * ((valueOf(scope, day, ccy) + wentOut) / (start + cameIn) / yardstick);
      }
    }
    return grown === null ? null : grown - 1;
  };

  const returnsOf = (scope: Scope) => {
    const measure = (ccy: Ccy, s: Series) => {
      const { measured } = against(scope, ccy, s);
      return scope.kind === 'asset' ? { ...measured, ret: timeWeighted(scope, ccy, s) } : measured;
    };
    return { home: measure(home, FLAT), usd: measure('USD', FLAT), real: { ...measure(home, market.cpi), estimated: at(market.cpi, t1).estimated } };
  };

  const all: Scope = { kind: 'all' };
  // Negative cash stays on the list: it means a deposit is missing, and hiding it would inflate the returns.
  const holdings = assets
    .filter((a) => Math.abs(qtyOn(a.id, t1)) >= DUST && hasPrice(a, t1))
    .map((a) => {
      const qty = qtyOn(a.id, t1);
      const { bid, ask } = quote(a, t1);
      return {
        assetId: a.id,
        names: a.names,
        qty,
        bid,
        ask,
        value: inEach(display, (c) => convert(qty * bid, a.quote, c, t1)),
        returns: returnsOf({ kind: 'asset', id: a.id }),
      };
    });

  return {
    period,
    t0,
    t1,
    value: inEach(display, (c) => valueOf(all, t1, c)),
    returns: returnsOf(all),
    benchmarks: benchmarks.map((b) => {
      const { v1, worth } = against(all, b.ccy, b.series);
      // The benchmark's money, valued today in a display currency, against the same money kept in that currency.
      const retIn = (ccy: Ccy) => {
        const base = against(all, ccy, FLAT).worth;
        return base > 0 ? convert(worth, b.ccy, ccy, t1) / base - 1 : null;
      };
      return {
        id: b.id,
        names: b.names,
        ret: Object.fromEntries(display.map((c) => [c, retIn(c)])),
        ahead: worth > 0 ? v1 / worth - 1 : null,
        estimated: at(b.series, t1).estimated,
      };
    }),
    holdings,
    unpriced: assets.filter((a) => Math.abs(qtyOn(a.id, t1)) >= DUST && !hasPrice(a, t1)).map((a) => a.symbol),
  };
}

const FOREVER = '9999-12-31' as Day;

export interface Position {
  trades: TradeView[];
  costBasis: Money;
  avgCost: { amount: number; ccy: Ccy };
  firstBought: Day;
}

// Each asset's buys and sells, and what the quantity still held cost: a buy adds its price and fee at that day's
// rates, a sell removes its share of the cost so far. `txns` are in day order.
export function positions(assets: Asset[], txns: Txn[], convert: Convert, display: Ccy[], splits: Splits = new Map()) {
  const quoteOf = new Map(assets.map((a) => [a.id, a.quote]));
  const open = new Map<AssetId, { trades: TradeView[]; qty: number; cost: number; shown: Money; first: Day }>();
  for (const t of txns) {
    if (t.kind === 'depositOpen') {
      open.set(depositAsset(t).id, { trades: [], qty: 1, cost: t.amount, shown: inEach(display, (c) => convert(t.amount, t.ccy, c, t.day)), first: t.day });
      continue;
    }
    if (t.kind !== 'buy' && t.kind !== 'sell') {
      continue;
    }
    const quote = quoteOf.get(t.asset) ?? t.ccy;
    const p = open.get(t.asset) ?? { trades: [], qty: 0, cost: 0, shown: inEach(display, () => 0), first: t.day };
    p.qty *= grownBy(splits.get(t.asset), p.trades.at(-1)?.day as Day ?? t.day, t.day);
    const worth = t.qty * t.price;
    if (t.kind === 'buy') {
      p.cost += convert(worth + t.fee, t.ccy, quote, t.day);
      for (const c of display) {
        p.shown[c] += convert(worth + t.fee, t.ccy, c, t.day);
      }
      p.qty += t.qty;
    } else {
      const kept = p.qty > t.qty ? 1 - t.qty / p.qty : 0;
      p.cost *= kept;
      for (const c of display) {
        p.shown[c] *= kept;
      }
      p.qty -= t.qty;
    }
    p.trades.push({
      id: t.id,
      day: t.day,
      kind: t.kind,
      qty: t.qty,
      price: t.price,
      ccy: t.ccy,
      amount: inEach(display, (c) => convert(worth, t.ccy, c, t.day)),
    });
    open.set(t.asset, p);
  }
  return new Map(
    [...open].map(([id, p]): [AssetId, Position] => {
      const qty = p.qty * grownBy(splits.get(id), (p.trades.at(-1)?.day as Day | undefined) ?? p.first, FOREVER);
      const position: Position = {
        trades: p.trades,
        costBasis: p.shown,
        avgCost: { amount: qty > 0 ? p.cost / qty : 0, ccy: quoteOf.get(id) ?? p.trades[0]?.ccy ?? '' },
        firstBought: p.first,
      };
      return [id, position];
    }),
  );
}
