import type { Ccy, Day } from './domain.ts';
import { at, type Series } from './series.ts';

// Each foreign currency's bank rate in the home currency.
export type FxSeries = Partial<Record<Ccy, Series>>;
export type Convert = (amount: number, from: Ccy, to: Ccy, day: Day) => number;

// What a bank would give: it buys foreign currency at its bid and sells it at its ask, so every cross goes
// through the home currency, a euro shown in dollars included.
// A day before the first stored rate uses that rate until the archive fills in. A source that's down shows as down,
// which beats hiding the whole portfolio behind one old entry.
const rateOn = (s: Series, day: Day) => at(s, s.points[0] && day < s.points[0].day ? s.points[0].day : day);

export function converter(fx: FxSeries, home: Ccy): Convert {
  const rate = (ccy: Ccy) => {
    const rates = fx[ccy];
    if (!rates) {
      throw new Error(`No ${ccy}${home} rate`);
    }
    return rates;
  };
  return (amount, from, to, day) => {
    if (from === to) {
      return amount;
    }
    const inHome = from === home ? amount : amount * rateOn(rate(from), day).bid;
    return to === home ? inHome : inHome / rateOn(rate(to), day).ask;
  };
}
