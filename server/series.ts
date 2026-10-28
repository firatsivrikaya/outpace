import { monthPos, type Day } from './domain.ts';

export interface Point {
  day: Day;
  bid: number;
  ask?: number;
}

// `step` carries the last point forward. `cpi` holds an index level on the 1st of each month and grows
// geometrically between them.
export interface Series {
  mode: 'step' | 'cpi';
  points: Point[];
}

export interface Quote {
  bid: number;
  ask: number;
  estimated: boolean;
}

export const FLAT: Series = { mode: 'step', points: [{ day: '0001-01-01' as Day, bid: 1 }] };

export const series = (mode: Series['mode'], points: Point[]): Series => ({
  mode,
  points: [...points].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
});

// Index of the last point on or before the day, or -1.
function floor(points: Point[], day: Day) {
  let lo = 0;
  let hi = points.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].day <= day) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export function at(s: Series, day: Day): Quote {
  const i = floor(s.points, day);
  if (i < 0) {
    throw new Error(`No price on or before ${day}`);
  }
  const p = s.points[i];
  if (s.mode === 'step' || p.day === day) {
    return { bid: p.bid, ask: p.ask ?? p.bid, estimated: false };
  }
  const next = s.points[i + 1];
  const [a, b] = next ? [p, next] : [s.points[i - 1], p];
  if (!a) {
    throw new Error(`One CPI point can't be extended to ${day}`);
  }
  const perMonth = (b.bid / a.bid) ** (1 / (monthPos(b.day) - monthPos(a.day)));
  const v = p.bid * perMonth ** (monthPos(day) - monthPos(p.day));
  return { bid: v, ask: v, estimated: !next };
}
