import { addDays, dayOfMs, msOfDay, type Day } from '../domain.ts';
import { at, series, type Point, type Series } from '../series.ts';
import { asList, asPositive, earliest, fetchOk, startsAfter, LIVE_TTL, type Feed, type Need } from './feed.ts';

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
export function parseKlines(body: unknown): { points: Point[]; next: Day | null } {
  const points = asList(body, 'Binance klines').map((raw) => {
    const k = asList(raw, 'Binance kline');
    return { day: dayOfMs(asPositive(k[0], 'Binance kline time')), bid: asPositive(k[4], 'Binance close') };
  });
  return { points, next: points.length === PAGE ? addDays(points.at(-1)!.day, 1) : null };
}

export async function* klinePages(fetchFn: typeof fetch, pair: string, from: Day) {
  let start: Day | null = from;
  while (start !== null) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=1d&startTime=${msOfDay(start)}&limit=${PAGE}`;
    const page: ReturnType<typeof parseKlines> = parseKlines(await (await fetchOk(fetchFn, url)).json());
    yield page.points;
    start = page.next;
  }
}

// A gold product in lira: the ounce in dollars at each day's USD/TRY bid, per gram of the pure gold it holds. This
// is its gold content, not a dealer's price, so it has no spread.
export function goldSeries(id: string, xau: readonly Point[], usdtry: Series): Series {
  const first = usdtry.points[0]?.day;
  const pure = PURE_GRAMS[id];
  return series(
    'step',
    xau.filter((p) => first !== undefined && p.day >= first).map((p) => ({ day: p.day, bid: (p.bid * at(usdtry, p.day).bid * pure) / GRAMS_PER_OUNCE })),
  );
}

const wantedFrom = (need: Need) => (earliest(need) < PAXG_SINCE ? PAXG_SINCE : earliest(need));

export const binance: Feed = {
  id: 'binance',
  names: { en: 'Ounce (PAXG)', tr: 'Ons (PAXG)' },
  // Today's daily candle is still open, so its close is the ounce's latest price.
  ttl: LIVE_TTL,
  lag: 1,
  wants: ({ store, need }) => startsAfter(store, XAU_SERIES, wantedFrom(need)),
  async pull({ store, fetch, need }) {
    const stored = store.points(XAU_SERIES);
    const wanted = wantedFrom(need);
    const from = stored.length > 0 && stored[0].day <= wanted ? stored.at(-1)!.day : wanted;
    let last: Day | null = null;
    for await (const points of klinePages(fetch, 'PAXGUSDT', from)) {
      store.putPoints(XAU_SERIES, points);
      last = points.at(-1)?.day ?? last;
    }
    return last;
  },
};
