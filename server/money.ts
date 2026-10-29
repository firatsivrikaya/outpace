import type { Ccy, Day } from './domain.ts';
import { at, type Series } from './series.ts';

// Each foreign currency's bank rate in the home currency.
export type FxSeries = Record<Ccy, Series>;
export type Convert = (amount: number, from: Ccy, to: Ccy, day: Day) => number;

// What a bank would give: it buys foreign currency at its bid and sells it at its ask, so every cross goes
// through the home currency, a euro shown in dollars included.
export function converter(fx: FxSeries, home: Ccy): Convert {
  const rate = (ccy: Ccy) => {
    if (!fx[ccy]) {
      throw new Error(`No ${ccy}${home} rate`);
    }
    return fx[ccy];
  };
  return (amount, from, to, day) => {
    if (from === to) {
      return amount;
    }
    const inHome = from === home ? amount : amount * at(rate(from), day).bid;
    return to === home ? inHome : inHome / at(rate(to), day).ask;
  };
}
