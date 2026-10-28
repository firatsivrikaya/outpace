import { addDays, dayOfMs, msOfDay, parseDay, type Day } from '../domain.ts';
import { at, series, type Point, type Series } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

export const XAU_SERIES = 'GOLD:XAUUSD';
export const GRAM_LIVE_SERIES = 'GOLD:GAUTRY';
const GRAMS_PER_OUNCE = 31.1035;
// PAXG, one token per troy ounce, is the free daily XAU/USD history; Binance lists it from this day.
const PAXG_SINCE = '2020-08-28' as Day;
const PAGE = 1000;

// Binance klines: [openTime, open, high, low, close, ...], one per UTC day.
export function parseKlines(body: unknown): Point[] {
  if (!Array.isArray(body)) {
    throw new Error('Binance returned no klines');
  }
  return body.map((k: unknown[]) => {
    const bid = Number(k[4]);
    if (!(bid > 0)) {
      throw new Error(`PAXG close ${String(k[4])}`);
    }
    return { day: dayOfMs(Number(k[0])), bid };
  });
}

// Truncgil's GRA is gram gold as a Grand Bazaar dealer quotes it now: Buying is what they pay, Selling what they ask.
export function parseTruncgil(body: unknown): Point {
  const b = body as { Update_Date?: unknown; GRA?: { Buying?: unknown; Selling?: unknown } };
  const day = parseDay(String(b.Update_Date).slice(0, 10));
  const bid = Number(b.GRA?.Buying);
  const ask = Number(b.GRA?.Selling);
  if (!(bid > 0 && ask >= bid)) {
    throw new Error('Truncgil has no gram gold quote');
  }
  return { day, bid, ask };
}

// Gram gold in lira: the ounce in dollars at each day's USD/TRY bid, per gram, with a live dealer quote taking
// the place of the derived price on its day.
export function gramSeries(xau: Point[], usdtry: Series, live: Point[]): Series {
  const first = usdtry.points[0]?.day;
  const byDay = new Map<string, Point>();
  for (const p of xau) {
    if (first !== undefined && p.day >= first) {
      byDay.set(p.day, { day: p.day, bid: (p.bid * at(usdtry, p.day).bid) / GRAMS_PER_OUNCE });
    }
  }
  for (const p of live) {
    byDay.set(p.day, p);
  }
  return series('step', [...byDay.values()]);
}

const startOf = (days: Day[]) => days.reduce((min, d) => (d < min ? d : min), days[0] ?? PAXG_SINCE);

export const binance: Feed = {
  id: 'binance',
  names: { en: 'Ounce (PAXG)', tr: 'Ons (PAXG)' },
  ttl: 60 * 60_000,
  lag: 1,
  wants({ store, need }) {
    const first = store.points(XAU_SERIES)[0]?.day;
    const start = startOf(need.days);
    return first === undefined || (first > start && first > PAXG_SINCE);
  },
  async pull({ store, fetch, need }) {
    const stored = store.points(XAU_SERIES);
    const wanted = startOf(need.days) < PAXG_SINCE ? PAXG_SINCE : startOf(need.days);
    let from = stored.length > 0 && stored[0].day <= wanted ? stored.at(-1)!.day : wanted;
    let last: Day | null = null;
    for (;;) {
      const url = `https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=1d&startTime=${msOfDay(from)}&limit=${PAGE}`;
      const points = parseKlines(await (await fetchOk(fetch, url)).json());
      store.putPoints(XAU_SERIES, points);
      if (points.length > 0) {
        last = points.at(-1)!.day;
      }
      if (points.length < PAGE) {
        return last;
      }
      from = addDays(last!, 1);
    }
  },
};

export const truncgil: Feed = {
  id: 'truncgil',
  names: { en: 'Gram gold (live)', tr: 'Gram altın (canlı)' },
  ttl: 5 * 60_000,
  lag: 0,
  async pull({ store, fetch }) {
    const p = parseTruncgil(await (await fetchOk(fetch, 'https://finans.truncgil.com/v4/today.json')).json());
    store.putPoints(GRAM_LIVE_SERIES, [p]);
    return p.day;
  },
};
