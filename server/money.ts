import type { Ccy, Day } from './domain.ts';
import { at, type Series } from './series.ts';

export type FxSeries = Record<Exclude<Ccy, 'TRY'>, Series>;
export type Convert = (amount: number, from: Ccy, to: Ccy, day: Day) => number;

// What a bank would give: it buys foreign currency at its bid and sells it at its ask, so every cross goes
// through lira, a euro shown in dollars included.
export function converter(fx: FxSeries): Convert {
  return (amount, from, to, day) => {
    if (from === to) {
      return amount;
    }
    const lira = from === 'TRY' ? amount : amount * at(fx[from], day).bid;
    return to === 'TRY' ? lira : lira / at(fx[to], day).ask;
  };
}
