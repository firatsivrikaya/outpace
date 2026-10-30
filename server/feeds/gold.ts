import { addDays, dayOfMs, msOfDay, type Day } from '../domain.ts';
import { at, series, type Point, type Series } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

export const XAU_SERIES = 'GOLD:XAUUSD';
// Pure gold in each product, per piece or per gram. Coins are 22 karat (22/24 fine) at their minted weight.
const PURE_GRAMS: Record<string, number> = {
  'GOLD:GAUTRY': 1,
  'GOLD:CEYREK': 1.604,
  'GOLD:YARIM': 3.208,
  'GOLD:TAM': 6.416,
  'GOLD:CUMHURIYET': 6.615,
  'GOLD:ATA': 6.615,
  'GOLD:BILEZIK22': 22 / 24,
};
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

// A gold product in lira: the ounce in dollars at each day's USD/TRY bid, per gram of the pure gold it holds. This
// is its gold content, not a dealer's price, so it has no spread.
export function goldSeries(id: string, xau: Point[], usdtry: Series): Series {
  const first = usdtry.points[0]?.day;
  const pure = PURE_GRAMS[id];
  return series(
    'step',
    xau.filter((p) => first !== undefined && p.day >= first).map((p) => ({ day: p.day, bid: (p.bid * at(usdtry, p.day).bid * pure) / GRAMS_PER_OUNCE })),
  );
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
