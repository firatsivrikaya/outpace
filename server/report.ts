import { addDays, addMonths, type Asset, type AssetId, type Ccy, type Day, type Period, type Txn } from './domain.ts';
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

const qtyOn = (txns: Txn[], day: Day) =>
  txns.reduce((q, t) => (t.day <= day ? q + (t.kind === 'buy' ? t.qty : -t.qty) : q), 0);

// Money into the position: a buy costs its fee on top, a sell hands back its proceeds less the fee.
const cashIn = (t: Txn) => (t.kind === 'buy' ? t.qty * t.price + t.fee : -(t.qty * t.price - t.fee));

export function buildReport(assets: Asset[], txns: Txn[], market: Market, benchmarks: Benchmark[], period: Period, today: Day) {
  const { t0, t1 } = windowOf(period, today, txns);
  const convert = converter(market.fx);
  const byAsset = new Map(assets.map((a) => [a.id, txns.filter((t) => t.assetId === a.id)]));
  const quote = (a: Asset, day: Day) => at(market.prices.get(a.id)!, day);

  const valueOf = (list: Asset[], day: Day, ccy: Ccy) =>
    list.reduce((sum, a) => {
      const q = qtyOn(byAsset.get(a.id)!, day);
      return q === 0 ? sum : sum + convert(q * quote(a, day).bid, a.quote, ccy, day);
    }, 0);

  // The value at both ends and the money moved between them, in one currency, against one series.
  const against = (list: Asset[], ccy: Ccy, s: Series) => {
    const ids = new Set(list.map((a) => a.id));
    const flows: Flow[] = txns
      .filter((t) => ids.has(t.assetId) && t.day > t0 && t.day <= t1)
      .map((t) => ({ day: t.day, amount: convert(cashIn(t), t.ccy, ccy, t.day) }));
    const v1 = valueOf(list, t1, ccy);
    const worth = shadow(flows, valueOf(list, t0, ccy), t0, t1, s);
    return { v1, worth, measured: { ret: worth > 0 ? v1 / worth - 1 : null, gain: v1 - worth } as Measured };
  };

  const returnsOf = (list: Asset[]) => ({
    try: against(list, 'TRY', FLAT).measured,
    usd: against(list, 'USD', FLAT).measured,
    real: { ...against(list, 'TRY', market.cpi).measured, estimated: at(market.cpi, t1).estimated },
  });

  const held = assets.filter((a) => qtyOn(byAsset.get(a.id)!, t1) > 0);
  const holdings = held.map((a) => {
    const qty = qtyOn(byAsset.get(a.id)!, t1);
    const { bid, ask } = quote(a, t1);
    return {
      assetId: a.id,
      names: a.names,
      qty,
      bid,
      ask,
      value: { TRY: convert(qty * bid, a.quote, 'TRY', t1), USD: convert(qty * bid, a.quote, 'USD', t1) },
      returns: returnsOf([a]),
    };
  });

  return {
    period,
    t0,
    t1,
    value: { TRY: valueOf(assets, t1, 'TRY'), USD: valueOf(assets, t1, 'USD') },
    returns: returnsOf(assets),
    benchmarks: benchmarks.map((b) => {
      const base = against(assets, b.ccy, FLAT).worth;
      const { v1, worth } = against(assets, b.ccy, b.series);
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
