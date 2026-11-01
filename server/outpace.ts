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
const SMALLEST_GROWTH = 1e-4;

const growthGrid = () => Array.from({ length: STEPS + 1 }, (_, i) => Math.exp((i / STEPS) * Math.log(1 + HIGHEST) + (1 - i / STEPS) * Math.log(SMALLEST_GROWTH)) - 1);

export function yearlyReturn(flows: Flow[], v1: number, t1: Day, s: Series) {
  const end = at(s, t1).bid;
  const points = flows.map((f) => ({ years: (msOfDay(t1) - msOfDay(f.day)) / YEAR, amount: (f.amount * end) / at(s, f.day).bid }));
  const shortBy = (rate: number) => points.reduce((sum, p) => sum + p.amount * (1 + rate) ** p.years, 0) - v1;
  if (points.every((p) => p.years === 0)) {
    return null;
  }
  const rates = growthGrid();
  const signs = rates.map(shortBy);
  const crossings = rates.slice(1).flatMap((rate, i) => (Math.sign(signs[i]) !== Math.sign(signs[i + 1]) ? [[rates[i], rate]] : []));
  const lostEverything = v1 === 0 && points.every((p) => p.amount >= 0);
  if (crossings.length !== 1) {
    return lostEverything ? LOWEST : null;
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
