import { msOfDay, type Day } from './domain.ts';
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

const YEAR = 365 * 86_400_000;

// The yearly rate that turns the money, moved when it moved, into what it became: what a bank rate would have had to
// be. Against a yardstick, each flow is first grown by it, so the answer is the rate beyond that yardstick. Null when
// no rate fits, which takes a history of mixed flows that crosses zero.
export function yearlyReturn(flows: Flow[], v1: number, t1: Day, s: Series) {
  const end = at(s, t1).bid;
  const points = flows.map((f) => ({ years: (msOfDay(t1) - msOfDay(f.day)) / YEAR, amount: (f.amount * end) / at(s, f.day).bid }));
  const shortBy = (rate: number) => points.reduce((sum, p) => sum + p.amount * (1 + rate) ** p.years, 0) - v1;
  let low = -0.99;
  let high = 10;
  // Money that came and went at once leaves nothing to rate.
  if (points.every((p) => p.years === 0) || (Math.abs(shortBy(low)) < 1e-9 && Math.abs(shortBy(high)) < 1e-9) || shortBy(low) * shortBy(high) > 0) {
    return null;
  }
  for (let i = 0; i < 100; i++) {
    const middle = (low + high) / 2;
    if (shortBy(low) * shortBy(middle) <= 0) {
      high = middle;
    } else {
      low = middle;
    }
  }
  return (low + high) / 2;
}
