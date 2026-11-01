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

const LOWEST = -1;
const HIGHEST = 1000;
const STEPS = 400;

// The yearly rate that turns the money, moved when it moved, into what it became: what a bank rate would have had to
// be. Against a yardstick, each flow is first grown by it, so the answer is the rate beyond that yardstick. Null when
// no single rate fits: flows that change sign can have none, or several.
export function yearlyReturn(flows: Flow[], v1: number, t1: Day, s: Series) {
  const end = at(s, t1).bid;
  const points = flows.map((f) => ({ years: (msOfDay(t1) - msOfDay(f.day)) / YEAR, amount: (f.amount * end) / at(s, f.day).bid }));
  const shortBy = (rate: number) => points.reduce((sum, p) => sum + p.amount * (1 + rate) ** p.years, 0) - v1;
  if (points.every((p) => p.years === 0)) {
    return null;
  }
  // Evenly spaced in growth, so the search looks as closely at -50% and +100% as near zero.
  const rates = Array.from({ length: STEPS + 1 }, (_, i) => Math.exp((i / STEPS) * Math.log(1 + HIGHEST) + (1 - i / STEPS) * Math.log(1e-4)) - 1);
  const signs = rates.map(shortBy);
  const crossings = rates.slice(1).flatMap((rate, i) => (Math.sign(signs[i]) !== Math.sign(signs[i + 1]) ? [[rates[i], rate]] : []));
  if (crossings.length !== 1) {
    return v1 === 0 && points.every((p) => p.amount >= 0) ? LOWEST : null;
  }
  let [low, high] = crossings[0];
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
