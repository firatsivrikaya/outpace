import type { Ccy, Period, Returns } from '../../../shared/view.ts';

// A day or a week of inflation is too small to tell apart from the return, so those periods leave it out everywhere.
export const inflationMeasurable = (p: Period) => p !== 'd' && p !== 'w';

export const returnsIn = (r: Returns, ccy: Ccy) => (ccy === 'USD' ? { ret: r.usd, real: r.realUsd } : { ret: r.home, real: r.real });

const HOME = { inflation: 'cpi', money: 'deposit' };
const DOLLAR = { inflation: 'uscpi', money: 'usmoney' };

// Each currency is compared with what idle money earns in that currency.
export function benchmarksFor(ccy: Ccy) {
  const [own, other] = ccy === 'USD' ? [DOLLAR, HOME] : [HOME, DOLLAR];
  return { ...own, hidden: [other.inflation, other.money] };
}
