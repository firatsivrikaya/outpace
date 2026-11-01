import { addDays, type Ccy, type Day, type Period } from './domain.ts';
import type { Convert } from './money.ts';
import { shadow, yearlyReturn, type Flow } from './outpace.ts';
import { at, FLAT, series, type Series } from './series.ts';
import type { ChartLines, ChartView, Names } from '../shared/view.ts';

export interface Benchmark {
  id: string;
  names: Names;
  ccy: Ccy;
  series: Series;
}

// The whole portfolio over a report's window: all a yardstick is measured against.
export interface Portfolio {
  period: Period;
  t0: Day;
  t1: Day;
  firstDay: Day;
  display: Ccy[];
  yearLong: boolean;
  convert: Convert;
  valueOn: (day: Day, ccy: Ccy) => number;
  flowsIn: (ccy: Ccy) => Flow[];
  reaches: (s: Series | undefined) => s is Series;
}

// Each benchmark's shadow as units of it: buying at each flow's price, so the running worth is one pass, not a sum per day.
export function chartOf({ period, t0, t1, firstDay, display, convert, valueOn, flowsIn, reaches }: Portfolio, benchmarks: Benchmark[]): ChartView | undefined {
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
    value: cents(days.map((day) => valueOn(day, ccy))),
    invested: cents(running(flowsIn(ccy), valueOn(t0, ccy), () => 1)),
    benchmarks: Object.fromEntries(
      benchmarks.filter((b) => reaches(b.series)).map((b) => {
        const worth = running(flowsIn(b.ccy), valueOn(t0, b.ccy) === 0 ? 0 : valueOn(t0, b.ccy) / at(b.series, t0).bid, (day) => at(b.series, day).bid);
        return [b.id, cents(worth.map((v, i) => convert(v, b.ccy, ccy, days[i])))];
      }),
    ),
  });
  return days.length < 2 ? undefined : { days, lines: Object.fromEntries(display.map((c) => [c, lines(c)])) };
}

// A yardstick seen from another currency: BIST 100 in dollars is the index over each day's dollar rate.
function yardstickIn(b: Benchmark, ccy: Ccy, { firstDay, t1, convert, flowsIn }: Portfolio) {
  if (ccy === b.ccy) {
    return b.series;
  }
  const days = [...new Set([firstDay, t1, ...flowsIn(ccy).flatMap((f) => [addDays(f.day, -1), f.day])])].filter((day) => day >= firstDay);
  return series('step', days.map((day) => ({ day, bid: convert(at(b.series, day).bid, b.ccy, ccy, day) })));
}

export function benchmarkRows(portfolio: Portfolio, benchmarks: Benchmark[]) {
  const { period, t0, t1, firstDay, display, yearLong, convert, valueOn, flowsIn, reaches } = portfolio;
  return benchmarks.map((b) => {
    const nothing = Object.fromEntries(display.map((c) => [c, null]));
    if (!reaches(b.series)) {
      return { id: b.id, names: b.names, ret: nothing, worth: nothing, estimated: true };
    }
    const worth = shadow(flowsIn(b.ccy), valueOn(t0, b.ccy), t0, t1, b.series);
    // What the yardstick itself did over the window, seen from a display currency.
    const retIn = (ccy: Ccy) => {
      const s = yardstickIn(b, ccy, portfolio);
      return at(s, t1).bid / at(s, firstDay).bid - 1;
    };
    const yearly =
      period === 'all' && yearLong
        ? {
            retPerYear: Object.fromEntries(display.map((c) => [c, yearlyReturn(flowsIn(c), convert(worth, b.ccy, c, t1), t1, FLAT)])),
          }
        : {};
    return {
      id: b.id,
      names: b.names,
      ret: Object.fromEntries(display.map((c) => [c, retIn(c)])),
      worth: Object.fromEntries(display.map((c) => [c, convert(worth, b.ccy, c, t1)])),
      estimated: at(b.series, t1).estimated,
      ...yearly,
    };
  });
}
