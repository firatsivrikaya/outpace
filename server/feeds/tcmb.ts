import type { MarketDb } from '../db.ts';
import { addDays, msOfDay, parseDay, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, UA, type Feed, type Need } from './feed.ts';

export const FX_SERIES = { USD: 'FX:USDTRY', EUR: 'FX:EURTRY' } as const;
// A bulletin is never more than a long holiday away, so a walk back stops after this many days.
const MAX_GAP = 15;

interface Bulletin {
  day: Day;
  USD: Point;
  EUR: Point;
}

// One day's indicative rates. ForexBuying is what the bank pays for a unit, ForexSelling what it charges.
export function parseTcmb(xml: string): Bulletin {
  const date = /<Tarih_Date[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/.exec(xml);
  if (!date) {
    throw new Error('TCMB bulletin has no date');
  }
  const day = parseDay(`${date[3]}-${date[2]}-${date[1]}`);
  const rate = (code: string): Point => {
    const block = new RegExp(`<Currency[^>]*\\bKod="${code}"[\\s\\S]*?</Currency>`).exec(xml)?.[0] ?? '';
    const read = (tag: string) => Number(new RegExp(`<${tag}>([\\d.]+)</${tag}>`).exec(block)?.[1]);
    const unit = read('Unit') || 1;
    const bid = read('ForexBuying') / unit;
    const ask = read('ForexSelling') / unit;
    if (!(bid > 0 && ask >= bid)) {
      throw new Error(`TCMB has no ${code} rate on ${day}`);
    }
    return { day, bid, ask };
  };
  return { day, USD: rate('USD'), EUR: rate('EUR') };
}

const archiveUrl = (day: Day) => {
  const [y, m, d] = day.split('-');
  return `https://www.tcmb.gov.tr/kurlar/${y}${m}/${d}${m}${y}.xml`;
};

const store = (s: MarketDb, b: Bulletin) => {
  s.putPoints(FX_SERIES.USD, [b.USD]);
  s.putPoints(FX_SERIES.EUR, [b.EUR]);
};

// The day whose bulletin would answer for `day`, if it isn't known yet: the walk back passes days already known
// to have none (weekends, holidays) and stops at a stored bulletin.
function unknownFor(s: MarketDb, known: Set<string>, day: Day) {
  for (let d = day, i = 0; i < MAX_GAP; i++, d = addDays(d, -1)) {
    if (known.has(d)) {
      return null;
    }
    if (!s.missed(FX_SERIES.USD, d)) {
      return d;
    }
  }
  return null;
}

const SETTLED = 10;
const isWeekend = (d: Day) => [0, 6].includes(new Date(msOfDay(d)).getUTCDay());

const pastDays = (days: Day[], today: Day) => [...new Set(days)].filter((d) => d < today).sort();

// Fetched a few at a time, so filling in years of history doesn't hold up the first pass or lean on TCMB's archive.
const BATCH = 50;

// The ledger's days first, then every weekday from the oldest known day, because a chart or a gold price can fall on
// any of them and carrying the last stored rate across a gap can be months out of date.
function wantedDays(s: MarketDb, need: Need) {
  const days = pastDays(need.days, need.today);
  const stored = s.points(FX_SERIES.USD)[0]?.day;
  const from = stored && (!days[0] || stored < days[0]) ? stored : days[0];
  const between: Day[] = [];
  for (let d = from; d !== undefined && d < need.today; d = addDays(d, 1)) {
    if (!isWeekend(d)) {
      between.push(d);
    }
  }
  return [...days, ...between];
}

// Stores the bulletin behind each day that lacks one, up to `budget` requests.
export async function fetchRates(s: MarketDb, fetch: typeof globalThis.fetch, days: Day[], budget = Infinity) {
  const known = new Set(s.points(FX_SERIES.USD).map((p) => p.day));
  let asked = 0;
  for (const day of days) {
    for (let d = unknownFor(s, known, day); d !== null && asked < budget; d = unknownFor(s, known, day)) {
      asked++;
      const res = await fetch(archiveUrl(d), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) {
        s.putMiss(FX_SERIES.USD, d);
        continue;
      }
      if (!res.ok) {
        throw new Error(`${archiveUrl(d)} answered ${res.status}`);
      }
      const b = parseTcmb(await res.text());
      store(s, b);
      known.add(b.day);
      known.add(d);
    }
  }
}

export const tcmb: Feed = {
  id: 'tcmb',
  names: { en: 'TCMB rates', tr: 'TCMB kurları' },
  ttl: 30 * 60_000,
  lag: 1,
  wants({ store: s, need }) {
    const known = new Set(s.points(FX_SERIES.USD).map((p) => p.day));
    return wantedDays(s, need).some((d) => unknownFor(s, known, d) !== null);
  },
  async pull({ store: s, fetch, need }) {
    const latest = parseTcmb(await (await fetchOk(fetch, 'https://www.tcmb.gov.tr/kurlar/today.xml')).text());
    store(s, latest);
    // A recent weekday with no bulletin may be a holiday, or an archive that hasn't caught up. Each pull asks again.
    for (let i = 1; i <= SETTLED; i++) {
      const d = addDays(need.today, -i);
      if (!isWeekend(d)) {
        s.forgetMiss(FX_SERIES.USD, d);
      }
    }
    await fetchRates(s, fetch, wantedDays(s, need), BATCH);
    return latest.day;
  },
};
