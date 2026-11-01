import { BALANCE, addDays, addMonths, msOfDay, type Asset, type AssetId, type Ccy, type Day, type Period, type Profile, type Txn } from './domain.ts';
import { depositAsset, expand, inside, type Posting, type Scope } from './ledger.ts';
import type { ChartLines, ChartView, Measured, Money, Names, SaleView, TradeView } from '../shared/view.ts';
import { converter, type Convert, type FxSeries } from './money.ts';
import { shadow, yearlyReturn, type Flow } from './outpace.ts';
import { dayReturn } from './returns.ts';
import { at, FLAT, pricedDay, series, type Point, type Series } from './series.ts';

export interface Benchmark {
  id: string;
  names: Names;
  ccy: Ccy;
  series: Series;
}

// New shares per old on each ex-date. Entries keep the quantities traded and prices stay raw, so the holding
// grows here on the day the price drops.
type Splits = Map<AssetId, Point[]>;
export const grownBy = (splits: Point[] | undefined, from: Day, to: Day) =>
  (splits ?? []).reduce((k, s) => (s.day > from && s.day <= to ? k * s.bid : k), 1);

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

export const DUST = 1e-6;

const FOREVER = '9999-12-31' as Day;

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
  // A holding with no price at all stays out of everything, the money that bought it included, or it reads as a loss.
  const priced = (id: AssetId) => (market.prices.get(id)?.points[0]?.day ?? '9999') <= t1;
  const counted = txns.filter((t) => !('asset' in t) || !t.asset || priced(t.asset));
  const postings = counted.flatMap((t) => expand(t).map((p) => ({ ...p, entry: t.id })));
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

  // A report asks for the same quantities and values thousands of times over, so each is worked out once.
  const byHolding = new Map<AssetId, Posting[]>();
  for (const p of postings) {
    if (p.account.kind === 'holding') {
      const list = byHolding.get(p.account.of) ?? [];
      list.push(p);
      byHolding.set(p.account.of, list);
    }
  }
  const remembered = <T>(work: (key: string) => T) => {
    const known = new Map<string, T>();
    return (key: string) => {
      if (!known.has(key)) {
        known.set(key, work(key));
      }
      return known.get(key)!;
    };
  };
  const qtyOnDay = remembered((key) => {
    const [id, day] = key.split('|') as [AssetId, Day];
    // A split counts from the first price after it. New York opens hours after Istanbul's day starts, and doubling the
    // shares against the old price would double the value until then.
    const prices = market.prices.get(id);
    const basis = prices ? pricedDay(prices, day) : day;
    const splits = market.splits?.get(id);
    return (byHolding.get(id) ?? []).reduce((q, p) => (p.day <= day ? q + (p.qty * grownBy(splits, p.day, basis)) / grownBy(splits, basis, p.day) : q), 0);
  });
  const qtyOn = (id: AssetId, day: Day) => qtyOnDay(`${id}|${day}`);

  const valueOnDay = remembered((key) => {
    const [scopeId, day, ccy] = key.split('|') as [string, Day, Ccy];
    return assets.reduce((sum, a) => {
      if (scopeId !== '' && scopeId !== a.id) {
        return sum;
      }
      const q = qtyOn(a.id, day);
      return Math.abs(q) < DUST || !hasPrice(a) ? sum : sum + convert(q * quote(a, day).bid, a.quote, ccy, day);
    }, 0);
  });
  const valueOf = (scope: Scope, day: Day, ccy: Ccy) => valueOnDay(`${scope.kind === 'asset' ? scope.id : ''}|${day}|${ccy}`);

  // The value at both ends and the money that crossed the scope's boundary between them, in one currency,
  // against one series.
  const flowsOnKey = remembered((key) => {
    const [id, ccy] = key.split('|');
    const scope: Scope = id === '' ? { kind: 'all' } : { kind: 'asset', id: id as AssetId };
    return postings.filter((p) => p.day > t0 && p.day <= t1 && inside(scope, p.account)).map((p) => ({ day: p.day, amount: convert(p.amount, p.ccy, ccy, p.day) }));
  });
  // Each entry nets to one amount, and a day's entries stay gross, so a same-day buy and sell don't cancel into a small
  // base. Fees are read from the ledger, because a price can't tell them from a day's move.
  const movesOnKey = remembered((key) => {
    const [id, ccy] = key.split('|');
    const scope: Scope = id === '' ? { kind: 'all' } : { kind: 'asset', id: id as AssetId };
    const entries = new Map<string, { day: Day; net: number; fees: number }>();
    for (const p of postings) {
      if (p.day > t0 && p.day <= t1 && inside(scope, p.account)) {
        const amount = convert(p.amount, p.ccy, ccy, p.day);
        const entry = entries.get(`${p.entry}|${p.day}`) ?? { day: p.day, net: 0, fees: 0 };
        entry.net += amount;
        entry.fees += p.account.kind === 'expense' ? amount : 0;
        entries.set(`${p.entry}|${p.day}`, entry);
      }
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
  });
  const movesOf = (scope: Scope, ccy: Ccy) => movesOnKey(`${scope.kind === 'asset' ? scope.id : ''}|${ccy}`);
  const flowsOf = (scope: Scope, ccy: Ccy): Flow[] => flowsOnKey(`${scope.kind === 'asset' ? scope.id : ''}|${ccy}`);

  const inForAYear = (flows: Flow[]) => {
    const added = flows.filter((f) => f.amount > 0);
    const money = added.reduce((sum, f) => sum + f.amount, 0);
    const years = added.reduce((sum, f) => sum + (f.amount * (msOfDay(t1) - msOfDay(f.day))) / (365 * 86_400_000), 0);
    return money > 0 && years / money >= 1;
  };
  const yearLong = inForAYear(flowsOf({ kind: 'all' }, home));

  const against = (scope: Scope, ccy: Ccy, s: Series) => {
    const flows = flowsOf(scope, ccy);
    const worth = shadow(flows, valueOf(scope, t0, ccy), t0, t1, s);
    return { worth, gain: valueOf(scope, t1, ccy) - worth };
  };

  const holdingsFromValuedAt = remembered((key) => {
    const [scopeId, from, to, ccy] = key.split('|') as [string, Day, Day, Ccy];
    return assets.reduce((sum, a) => {
      const q = scopeId === '' || scopeId === a.id ? qtyOn(a.id, from) : 0;
      if (q < DUST || !hasPrice(a)) {
        return sum;
      }
      const k = grownBy(market.splits?.get(a.id), pricedDay(market.prices.get(a.id)!, from), pricedDay(market.prices.get(a.id)!, to));
      return sum + convert(q * k * quote(a, to).bid, a.quote, ccy, to);
    }, 0);
  });

  // Negative cash is a deposit not entered yet, so it counts as money that arrived when it was spent, and filling it
  // isn't new money. A loss can't be made out of money that was never there.
  const cash = assets.filter((a) => a.market === 'CASH');
  const owedOn = (day: Day, ccy: Ccy) => cash.reduce((sum, a) => sum + convert(Math.max(-qtyOn(a.id, day), 0), a.quote, ccy, day), 0);
  const cashDays = [...new Set(postings.filter((p) => p.account.kind === 'holding' && p.account.of.startsWith('CASH:') && p.day > t0 && p.day <= t1).map((p) => p.day))];

  // Since purchase, until the money has been in for a year, a chain would let small early amounts speak for the rest.
  const mostAtWork = (ccy: Ccy) => {
    const flows = [...flowsOf({ kind: 'all' }, ccy)].sort((a, b) => (a.day < b.day ? -1 : 1));
    const days = [...new Set([...flows.map((f) => f.day), ...cashDays])].sort();
    return days.reduce((most, day) => Math.max(most, flows.reduce((sum, f) => (f.day <= day ? sum + f.amount : sum), 0) + owedOn(day, ccy)), 0);
  };

  const timeWeighted = (scope: Scope, ccy: Ccy, s: Series) => {
    const moves = movesOf(scope, ccy);
    const owed = (day: Day) => (scope.kind === 'all' ? owedOn(day, ccy) : 0);
    const at0 = (day: Day) => valueOf(scope, day, ccy) + owed(day);
    const debtDays = scope.kind === 'all' ? cashDays.filter((day) => owed(day) !== owed(addDays(day, -1))) : [];
    const moved = new Set([...moves.keys(), ...debtDays]);
    const marks = [...new Set([t0, ...[...moved].flatMap((day) => [addDays(day, -1), day]), t1])].filter((day) => day >= t0).sort();
    let grown: number | null = null;
    for (const [i, day] of marks.entries()) {
      if (i === 0) {
        continue;
      }
      const before = marks[i - 1];
      const { cameIn, wentOut, fees } = moves.get(day) ?? { cameIn: 0, wentOut: 0, fees: 0 };
      const newDebt = moved.has(day) ? owed(day) - owed(before) : 0;
      const start = at0(before);
      const money = {
        start,
        end: at0(day),
        cameIn: Math.max(cameIn + newDebt, 0),
        wentOut: wentOut + Math.max(-cameIn - newDebt, 0),
        fees,
      };
      const firstMoney = start <= 0;
      const nothingToMeasure = money.cameIn <= DUST || money.end + money.wentOut <= DUST;
      if (firstMoney && nothingToMeasure) {
        continue;
      }
      const carried = money.cameIn > 0 ? holdingsFromValuedAt(`${scope.kind === 'asset' ? scope.id : ''}|${before}|${day}|${ccy}`) : start;
      const yardstick = firstMoney ? 1 : at(s, day).bid / at(s, before).bid;
      grown = (grown ?? 1) * (dayReturn({ ...money, carried }) / yardstick);
    }
    return grown === null ? null : grown - 1;
  };

  const held =
    period === 'all' ? positions(assets, counted, convert, [...new Set([home, 'USD', ...display])], market.splits, t1) : new Map<AssetId, Position>();

  // Since purchase, a holding is what brokers show: the open lots against what they cost. In other periods, and for
  // cash, which has no lots, it is what the holding did over the window.
  const sinceBought = (id: AssetId, ccy: Ccy, s: Series) => {
    const lots = held.get(id)?.lots ?? [];
    const cost = lots.reduce((sum, lot) => sum + lot.qty * lot.shown[ccy] * (at(s, t1).bid / at(s, lot.day).bid), 0);
    return cost > 0 ? valueOf({ kind: 'asset', id }, t1, ccy) / cost - 1 : null;
  };

  // As a yearly rate: each open lot is money that went in on its day. Under a year it would be a guess.
  const lotsPerYear = (id: AssetId, ccy: Ccy, s: Series) => {
    const lots = held.get(id)?.lots ?? [];
    if (!inForAYear(lots.map((lot) => ({ day: lot.day, amount: lot.qty * lot.shown[ccy] })))) {
      return null;
    }
    return yearlyReturn(lots.map((lot) => ({ day: lot.day, amount: lot.qty * lot.shown[ccy] })), valueOf({ kind: 'asset', id }, t1, ccy), t1, s);
  };

  // Over a window, cash does what its currency did. Chaining it fails: a balance that keeps passing through zero
  // has nothing to compound.
  const currencyMove = (id: AssetId, ccy: Ccy, s: Series) => {
    if (s.points[0].day > t0) {
      return null;
    }
    const quote = assets.find((a) => a.id === id)!.quote;
    return (convert(1, quote, ccy, t1) * at(s, t0).bid) / (convert(1, quote, ccy, t0) * at(s, t1).bid) - 1;
  };

  const windowReturn = (id: AssetId, ccy: Ccy, s: Series) => {
    if (period === 'all') {
      return null;
    }
    return id.startsWith('CASH:') ? currencyMove(id, ccy, s) : timeWeighted({ kind: 'asset', id }, ccy, s);
  };

  const all: Scope = { kind: 'all' };

  const returnsOf = (scope: Scope) => {
    const measure = (ccy: Ccy, s: Series): Measured => {
      const { gain, worth } = against(scope, ccy, s);
      if (scope.kind === 'asset') {
        const ret = sinceBought(scope.id, ccy, s) ?? windowReturn(scope.id, ccy, s);
        return period === 'all' ? { gain, ret, perYear: lotsPerYear(scope.id, ccy, s) } : { gain, ret };
      }
      const chained = { gain, ret: timeWeighted(scope, ccy, s) };
      if (period !== 'all') {
        return chained;
      }
      if (yearLong) {
        return { ...chained, perYear: yearlyReturn(flowsOf(scope, ccy), valueOf(scope, t1, ccy), t1, s) };
      }
      const most = mostAtWork(ccy);
      const moneyIn = flowsOf(all, ccy).reduce((sum, f) => sum + f.amount, 0);
      return { gain, ret: most > 0 ? gain / (most + worth - moneyIn) : null };
    };
    const afterInflation = (ccy: Ccy, s: Series | undefined) => (reaches(s) ? { ...measure(ccy, s), estimated: at(s, t1).estimated } : { ret: null, gain: 0, estimated: true });
    return { home: measure(home, FLAT), usd: measure('USD', FLAT), real: afterInflation(home, market.cpi), realUsd: afterInflation('USD', market.usCpi) };
  };


  // A yardstick seen from another currency: BIST 100 in dollars is the index over each day's dollar rate.
  const yardstickIn = (b: Benchmark, ccy: Ccy) => {
    if (ccy === b.ccy) {
      return b.series;
    }
    const days = [...new Set([firstDay, t1, ...flowsOf(all, ccy).flatMap((f) => [addDays(f.day, -1), f.day])])].filter((day) => day >= firstDay);
    return series('step', days.map((day) => ({ day, bid: convert(at(b.series, day).bid, b.ccy, ccy, day) })));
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
        qty,
        bid,
        ask,
        value: inEach(display, (c) => convert(qty * bid, a.quote, c, t1)),
        returns: returnsOf({ kind: 'asset', id: a.id }),
      };
    });

  const moved = assets
    .filter((a) => hasPrice(a) && (qtyOn(a.id, t0) !== 0 || qtyOn(a.id, t1) !== 0 || flowsOf({ kind: 'asset', id: a.id }, home).length > 0))
    .map((a) => ({ assetId: a.id, gain: inEach(display, (c) => against({ kind: 'asset', id: a.id }, c, FLAT).gain) }));

  // Each benchmark's shadow as units of it: buying at each flow's price, so the running worth is one pass, not a sum per day.
  const chartOf = (): ChartView | undefined => {
    if (period === 'd') {
      return undefined;
    }
    const step = period === 'w' || period === 'm' ? 1 : 7;
    const days: Day[] = [];
    for (let day = t1; day >= firstDay; day = addDays(day, -step)) {
      days.unshift(day);
    }
    if (days[0] !== firstDay) {
      days.unshift(firstDay);
    }
    const running = (flows: Flow[], start: number, each: (day: Day) => number) => {
      const sorted = [...flows].sort((a, b) => (a.day < b.day ? -1 : 1));
      let held = start;
      let next = 0;
      return days.map((day) => {
        for (; next < sorted.length && sorted[next].day <= day; next++) {
          held += sorted[next].amount / each(sorted[next].day);
        }
        return held * each(day);
      });
    };
    const cents = (list: number[]) => list.map((v) => Math.round(v * 100) / 100);
    const lines = (ccy: Ccy): ChartLines => ({
      value: cents(days.map((day) => valueOf(all, day, ccy))),
      invested: cents(running(flowsOf(all, ccy), valueOf(all, t0, ccy), () => 1)),
      benchmarks: Object.fromEntries(
        benchmarks.filter((b) => reaches(b.series)).map((b) => {
          const worth = running(flowsOf(all, b.ccy), valueOf(all, t0, b.ccy) === 0 ? 0 : valueOf(all, t0, b.ccy) / at(b.series, t0).bid, (day) => at(b.series, day).bid);
          return [b.id, cents(worth.map((v, i) => convert(v, b.ccy, ccy, days[i])))];
        }),
      ),
    });
    return days.length < 2 ? undefined : { days, lines: Object.fromEntries(display.map((c) => [c, lines(c)])) };
  };

  return {
    period,
    t0,
    t1,
    chart: chartOf(),
    value: inEach(display, (c) => valueOf(all, t1, c)),
    returns: returnsOf(all),
    benchmarks: benchmarks.map((b) => {
      const nothing = Object.fromEntries(display.map((c) => [c, null]));
      if (!reaches(b.series)) {
        return { id: b.id, names: b.names, ret: nothing, ahead: nothing, worth: nothing, estimated: true };
      }
      const { worth } = against(all, b.ccy, b.series);
      const inCcy = (ccy: Ccy) => yardstickIn(b, ccy);
      // What the yardstick itself did over the window, seen from a display currency.
      const retIn = (ccy: Ccy) => {
        const s = inCcy(ccy);
        return at(s, t1).bid / at(s, firstDay).bid - 1;
      };
      const yearly =
        period === 'all' && yearLong
          ? {
              aheadPerYear: Object.fromEntries(display.map((c) => [c, yearlyReturn(flowsOf(all, c), valueOf(all, t1, c), t1, inCcy(c))])),
              retPerYear: Object.fromEntries(display.map((c) => [c, yearlyReturn(flowsOf(all, c), convert(worth, b.ccy, c, t1), t1, FLAT)])),
            }
          : {};
      return {
        id: b.id,
        names: b.names,
        ret: Object.fromEntries(display.map((c) => [c, retIn(c)])),
        ahead: Object.fromEntries(display.map((c) => [c, timeWeighted(all, c, inCcy(c))])),
        worth: Object.fromEntries(display.map((c) => [c, convert(worth, b.ccy, c, t1)])),
        estimated: at(b.series, t1).estimated,
        ...yearly,
      };
    }),
    holdings,
    moved,
    unpriced: [...new Set(txns.flatMap((t) => ('asset' in t && t.asset && !priced(t.asset) ? [t.asset] : [])))]
      .filter((id) => Math.abs(txns.filter((t) => 'asset' in t && t.asset === id).flatMap(expand).reduce((q, p) => (p.account.kind === 'holding' && p.account.of === id ? q + p.qty : q), 0)) >= DUST)
      .map((id) => id.split(':')[1]),
  };
}

// Shares still held from one buy. Costs are per share, without fees, as brokers show them.
interface Lot {
  qty: number;
  day: Day;
  cost: number;
  shown: Money;
}

interface Position {
  trades: TradeView[];
  sales: SaleView[];
  lots: Lot[];
  costBasis: Money;
  avgCost: { amount: number; ccy: Ccy };
  firstBought: Day;
}

// Below this, what a sale leaves is float dust from fractional shares.
const LOT_DUST = 1e-9;
const buysFirst = (a: Txn, b: Txn) => (a.day === b.day ? Number(b.kind === 'buy') - Number(a.kind === 'buy') : 0);

// Each asset's buys and sells, and the lots still open: first in, first out, as US brokers count them. Entries only
// have a day, and lots leave oldest first, so a day's buys going before its sells gives the same lots.
export function positions(assets: Asset[], txns: Txn[], convert: Convert, display: Ccy[], splits: Splits = new Map(), until: Day = FOREVER) {
  const quoteOf = new Map(assets.map((a) => [a.id, a.quote]));
  const open = new Map<AssetId, { trades: TradeView[]; lots: Lot[]; sales: SaleView[]; openedOn?: Day }>();
  const grow = (id: AssetId, lots: Lot[], to: Day) => {
    for (const lot of lots) {
      const k = grownBy(splits.get(id), lot.day, to);
      lot.qty *= k;
      lot.cost /= k;
      lot.shown = inEach(display, (c) => lot.shown[c] / k);
    }
  };
  for (const t of txns.filter((x) => x.day <= until).sort(buysFirst)) {
    if (t.kind === 'depositOpen') {
      open.set(depositAsset(t).id, { trades: [], sales: [], lots: [{ qty: 1, day: t.day, cost: t.amount, shown: inEach(display, (c) => convert(t.amount, t.ccy, c, t.day)) }] });
      continue;
    }
    if (t.kind !== 'buy' && t.kind !== 'sell') {
      continue;
    }
    const quote = quoteOf.get(t.asset) ?? t.ccy;
    const p = open.get(t.asset) ?? { trades: [], lots: [], sales: [] };
    const worth = t.qty * t.price;
    if (t.kind === 'buy') {
      p.openedOn ??= t.day;
      p.lots.push({ qty: t.qty, day: t.day, cost: convert(t.price, t.ccy, quote, t.day), shown: inEach(display, (c) => convert(t.price, t.ccy, c, t.day)) });
    } else {
      let left = t.qty;
      const cost = inEach(display, () => 0);
      while (left > LOT_DUST && p.lots.length > 0) {
        const lot = p.lots[0];
        const k = grownBy(splits.get(t.asset), lot.day, t.day);
        const take = Math.min(left, lot.qty * k);
        for (const c of display) {
          cost[c] += (take / k) * lot.shown[c];
        }
        lot.qty -= take / k;
        left -= take;
        if (lot.qty <= LOT_DUST) {
          p.lots.shift();
        }
      }
      if (p.lots.length === 0) {
        p.openedOn = undefined;
      }
      if (t.broker !== BALANCE) {
        p.sales.push({ tradeId: t.id, day: t.day, qty: t.qty, price: inEach(display, (c) => convert(t.price, t.ccy, c, t.day)), proceeds: inEach(display, (c) => convert(worth, t.ccy, c, t.day)), cost, gain: inEach(display, (c) => convert(worth, t.ccy, c, t.day) - cost[c]) });
      }
    }
    p.trades.push({
      id: t.id,
      day: t.day,
      kind: t.kind,
      qty: t.qty,
      price: t.price,
      ccy: t.ccy,
      amount: inEach(display, (c) => convert(worth, t.ccy, c, t.day)),
      heldAfter: p.lots.reduce((sum, lot) => sum + lot.qty * grownBy(splits.get(t.asset), lot.day, t.day), 0),
      ...(t.broker === BALANCE ? { fromBalance: true } : {}),
    });
    open.set(t.asset, p);
  }
  // Cash has no trades of its own but keeps lots the same way: whatever came in, at the rate it came in at. A day's
  // arrivals go first, as with buys.
  const cash = txns
    .flatMap((t) => expand(t).map((p) => ({ ...p, earned: t.kind === 'interest' })))
    .filter((p) => p.account.kind === 'holding' && p.account.of.startsWith('CASH:') && p.day <= until && p.qty !== 0)
    .sort((a, b) => (a.day === b.day ? Math.sign(b.qty) - Math.sign(a.qty) : a.day < b.day ? -1 : 1));
  // A balance can dip below zero, and the next arrival fills that hole before it becomes a lot.
  const overdrawn = new Map<AssetId, number>();
  for (const p of cash) {
    const id = (p.account as { of: AssetId }).of;
    const held = open.get(id) ?? { trades: [], lots: [], sales: [] };
    if (p.qty > 0) {
      const filled = Math.min(p.qty, overdrawn.get(id) ?? 0);
      overdrawn.set(id, (overdrawn.get(id) ?? 0) - filled);
      // Interest cost nothing, so what it adds shows as a return.
      const unit = p.earned ? 0 : p.amount / p.qty;
      if (p.qty - filled > LOT_DUST) {
        held.lots.push({ qty: p.qty - filled, day: p.day, cost: unit, shown: inEach(display, (c) => convert(unit, p.ccy, c, p.day)) });
      }
    } else {
      let left = -p.qty;
      while (left > LOT_DUST && held.lots.length > 0) {
        const lot = held.lots[0];
        const take = Math.min(left, lot.qty);
        lot.qty -= take;
        left -= take;
        if (lot.qty <= LOT_DUST) {
          held.lots.shift();
        }
      }
      if (left > LOT_DUST) {
        overdrawn.set(id, (overdrawn.get(id) ?? 0) + left);
      }
    }
    open.set(id, held);
  }
  return new Map(
    [...open].map(([id, p]): [AssetId, Position] => {
      const firstBought = p.openedOn ?? p.lots[0]?.day ?? (p.trades[0]?.day as Day);
      const bought = p.lots.map((lot) => ({ ...lot }));
      grow(id, bought, FOREVER);
      const qty = bought.reduce((sum, lot) => sum + lot.qty, 0);
      const position: Position = {
        trades: p.trades,
        sales: p.sales,
        lots: bought,
        costBasis: inEach(display, (c) => bought.reduce((sum, lot) => sum + lot.qty * lot.shown[c], 0)),
        avgCost: { amount: qty > 0 ? bought.reduce((sum, lot) => sum + lot.qty * lot.cost, 0) / qty : 0, ccy: quoteOf.get(id) ?? p.trades[0]?.ccy ?? '' },
        firstBought,
      };
      return [id, position];
    }),
  );
}
