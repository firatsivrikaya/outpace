import type { Day } from './domain.ts';
import { at, type Series } from './series.ts';

// Money put in (positive) or taken out (negative) on a day, in the measuring currency.
export interface Flow {
  day: Day;
  amount: number;
}

// The shadow portfolio: the same money, moved on the same days, held in the series instead. Against a flat
// series it is the money put in, so the result is the plain return; against CPI it is the real return.
export function shadow(flows: Flow[], v0: number, t0: Day, t1: Day, s: Series) {
  const end = at(s, t1).bid;
  let worth = v0 === 0 ? 0 : (v0 * end) / at(s, t0).bid;
  for (const f of flows) {
    worth += (f.amount * end) / at(s, f.day).bid;
  }
  return worth;
}

export const outpace = (flows: Flow[], v0: number, t0: Day, v1: number, t1: Day, s: Series) =>
  v1 / shadow(flows, v0, t0, t1, s) - 1;
