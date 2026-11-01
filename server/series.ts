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
  // The newest price, when it looks wrong and is being kept out until later prices confirm it.
  held?: Point;
}

// How many later prices must agree before a sudden new level is believed.
const CONFIRM = 2;

const apart = (a: number, b: number) => Math.max(a / b, b / a) - 1;

// A source's typo would otherwise go straight into every total. A jump past the limit is dropped unless the prices after
// it agree: a real move stays, and one bad day doesn't. A split is a jump everyone expects, so it's taken out first.
export function screened(s: Series, limit: number, splits: Point[] = []): Series {
  const kept: Point[] = [];
  let held: Point | undefined;
  s.points.forEach((p, i) => {
    const last = kept.at(-1);
    const split = splits.filter((x) => last && x.day > last.day && x.day <= p.day).reduce((k, x) => k * x.bid, 1);
    if (!last || apart(p.bid * split, last.bid) <= limit) {
      kept.push(p);
      held = undefined;
      return;
    }
    const after = s.points.slice(i + 1, i + 1 + CONFIRM);
    if (after.length === CONFIRM && after.every((q) => apart(q.bid, p.bid) <= limit)) {
      kept.push(p);
    } else if (after.length < CONFIRM && apart(p.bid, last.bid) > limit) {
      held = p;
    }
  });
  return { ...s, points: kept, ...(held ? { held } : {}) };
}

// The day of the price a day uses, so a quantity can be put on the same basis as it.
export const pricedDay = (s: Series, day: Day) => s.points[floor(s.points, day)]?.day ?? day;

interface Quote {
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

// What a holder who reinvests every dividend has, as an index: on each ex-date the dividend buys more at that
// day's close. Closes and dividends are both per share and unadjusted; a split's ratio (new shares per old)
// carries the index across the day the price is cut.
export function totalReturn(closes: Point[], dividends: Point[], splits: Point[] = []): Series {
  const paid = new Map(dividends.map((d) => [d.day, d.bid]));
  const split = new Map(splits.map((s) => [s.day, s.bid]));
  const sorted = [...closes].sort((a, b) => (a.day < b.day ? -1 : 1));
  let level = 1;
  const points = sorted.map((p, i) => {
    if (i > 0) {
      level *= ((p.bid + (paid.get(p.day) ?? 0)) * (split.get(p.day) ?? 1)) / sorted[i - 1].bid;
    }
    return { day: p.day, bid: level };
  });
  return series('step', points);
}
