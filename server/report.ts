import { addDays, addMonths, type Asset, type AssetId, type Ccy, type Day, type Period, type Txn } from './domain.ts';
import { expand, inside, type Scope } from './ledger.ts';
import { converter, type FxSeries } from './money.ts';
import { shadow, type Flow } from './outpace.ts';
import { at, FLAT, type Series } from './series.ts';

export interface Benchmark {
  id: string;
  ccy: Ccy;
  series: Series;
}

export interface Market {
  prices: Map<AssetId, Series>;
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

export function buildReport(assets: Asset[], txns: Txn[], market: Market, benchmarks: Benchmark[], period: Period, today: Day) {
  const { t0, t1 } = windowOf(period, today, txns);
  const convert = converter(market.fx);
  const postings = txns.flatMap(expand);
  const quote = (a: Asset, day: Day) => at(market.prices.get(a.id)!, day);

  const qtyOn = (id: AssetId, day: Day) =>
    postings.reduce((q, p) => (p.day <= day && p.account.kind === 'holding' && p.account.of === id ? q + p.qty : q), 0);

  const valueOf = (scope: Scope, day: Day, ccy: Ccy) =>
    assets.reduce((sum, a) => {
      if (scope.kind === 'asset' && scope.id !== a.id) {
        return sum;
      }
      const q = qtyOn(a.id, day);
      return Math.abs(q) < DUST ? sum : sum + convert(q * quote(a, day).bid, a.quote, ccy, day);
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

  const returnsOf = (scope: Scope) => ({
    try: against(scope, 'TRY', FLAT).measured,
    usd: against(scope, 'USD', FLAT).measured,
    real: { ...against(scope, 'TRY', market.cpi).measured, estimated: at(market.cpi, t1).estimated },
  });

  const all: Scope = { kind: 'all' };
  // Negative cash stays on the list: it means a deposit is missing, and hiding it would inflate the returns.
  const holdings = assets
    .filter((a) => Math.abs(qtyOn(a.id, t1)) >= DUST)
    .map((a) => {
      const qty = qtyOn(a.id, t1);
      const { bid, ask } = quote(a, t1);
      return {
        assetId: a.id,
        names: a.names,
        qty,
        bid,
        ask,
        value: { TRY: convert(qty * bid, a.quote, 'TRY', t1), USD: convert(qty * bid, a.quote, 'USD', t1) },
        returns: returnsOf({ kind: 'asset', id: a.id }),
      };
    });

  return {
    period,
    t0,
    t1,
    value: { TRY: valueOf(all, t1, 'TRY'), USD: valueOf(all, t1, 'USD') },
    returns: returnsOf(all),
    benchmarks: benchmarks.map((b) => {
      const base = against(all, b.ccy, FLAT).worth;
      const { v1, worth } = against(all, b.ccy, b.series);
      return {
        id: b.id,
        ret: base > 0 ? worth / base - 1 : null,
        ahead: worth > 0 ? v1 / worth - 1 : null,
        estimated: at(b.series, t1).estimated,
      };
    }),
    holdings,
  };
}
