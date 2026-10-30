import { addDays, dayOfMs, msOfDay, parseDay, type Day } from '../domain.ts';
import { at, series, splice, type Point, type Series } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

export const XAU_SERIES = 'GOLD:XAUUSD';
export const GRAM_LIVE_SERIES = 'GOLD:GAUTRY';
// Each dealer-quoted product and its key in Truncgil's feed.
export const DEALER_QUOTES: Record<string, string> = {
  [GRAM_LIVE_SERIES]: 'GRA',
  'GOLD:CEYREK': 'CEYREKALTIN',
  'GOLD:YARIM': 'YARIMALTIN',
  'GOLD:TAM': 'TAMALTIN',
  'GOLD:CUMHURIYET': 'CUMHURIYETALTINI',
  'GOLD:ATA': 'ATAALTIN',
  'GOLD:BILEZIK22': 'YIA',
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

// Truncgil quotes what a Grand Bazaar dealer does now: Buying is what they pay, Selling what they ask. Gram gold
// must be there; a coin missing from one response just keeps its last quote.
export function parseTruncgil(body: unknown): Record<string, Point> {
  const b = body as Record<string, { Buying?: unknown; Selling?: unknown } | undefined> & { Update_Date?: unknown };
  const day = parseDay(String(b.Update_Date).slice(0, 10));
  const out: Record<string, Point> = {};
  for (const [series, key] of Object.entries(DEALER_QUOTES)) {
    const bid = Number(b[key]?.Buying);
    const ask = Number(b[key]?.Selling);
    if (bid > 0 && ask >= bid) {
      out[series] = { day, bid, ask };
    }
  }
  if (!out[GRAM_LIVE_SERIES]) {
    throw new Error('Truncgil has no gram gold quote');
  }
  return out;
}

// A gold product in lira: the ounce in dollars at each day's USD/TRY bid, per gram, with live dealer quotes taking
// its place from their first day. Splicing scales the estimate to the first quote, so a coin needs no weight or
// karat of its own: its history moves with gram gold at the level dealers quote it.
export function gramSeries(xau: Point[], usdtry: Series, live: Point[]): Series {
  const first = usdtry.points[0]?.day;
  const estimate = xau
    .filter((p) => first !== undefined && p.day >= first)
    .map((p) => ({ day: p.day, bid: (p.bid * at(usdtry, p.day).bid) / GRAMS_PER_OUNCE }));
  return series('step', splice(estimate, live));
}

// A coin's level comes only from dealers. Before its first quote it has no price: a gram price would undervalue it.
export function dealerSeries(id: string, xau: Point[], usdtry: Series, live: Point[]): Series {
  return id === GRAM_LIVE_SERIES || live.length > 0 ? gramSeries(xau, usdtry, live) : series('step', []);
}

// Truncgil has been seen cutting its JSON off mid-record at a fixed length, past the metals this reads. The complete
// records before the cut are good.
export function readTruncated(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(`${text.slice(0, text.lastIndexOf('},"') + 1)}}`);
  }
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
    const quotes = parseTruncgil(readTruncated(await (await fetchOk(fetch, 'https://finans.truncgil.com/v4/today.json')).text()));
    for (const [series, p] of Object.entries(quotes)) {
      store.putPoints(series, [p]);
    }
    return quotes[GRAM_LIVE_SERIES].day;
  },
};
