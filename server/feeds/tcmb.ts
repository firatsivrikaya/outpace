import type { MarketDb } from '../db.ts';
import { addDays, msOfDay, parseDay, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, keepGoing, UA, type Feed, type Need } from './feed.ts';

export const FX_SERIES = { USD: 'FX:USDTRY', EUR: 'FX:EURTRY' } as const;
// A bulletin is never more than a long holiday away, so a walk back stops after this many days.
const MAX_GAP = 15;
const GIVE_UP_AFTER = 3;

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

const passedOver = (s: MarketDb, day: Day) => s.missed(FX_SERIES.USD, day) || s.strikes(FX_SERIES.USD, day) >= GIVE_UP_AFTER;

// The day whose bulletin would answer for `day`, if it isn't known yet: the walk back passes days already known
// to have none (weekends, holidays) and stops at a stored bulletin.
function unknownFor(s: MarketDb, known: Set<string>, day: Day) {
  for (let d = day, i = 0; i < MAX_GAP; i++, d = addDays(d, -1)) {
    if (known.has(d)) {
      return null;
    }
    if (!passedOver(s, d)) {
      return d;
    }
  }
  return null;
}

const SETTLED = 10;
const isWeekend = (d: Day) => [0, 6].includes(new Date(msOfDay(d)).getUTCDay());

const pastDays = (days: Day[], today: Day) => [...new Set(days)].filter((d) => d < today).sort();

const RATES_PER_PULL = 50;

function weekdaysFrom(from: Day | undefined, today: Day) {
  const days: Day[] = [];
  for (let d = from; d !== undefined && d < today; d = addDays(d, 1)) {
    if (!isWeekend(d)) {
      days.push(d);
    }
  }
  return days;
}

function wantedDays(s: MarketDb, need: Need) {
  const ledgerDays = pastDays(need.days, need.today);
  const oldestKnown = [ledgerDays[0], s.points(FX_SERIES.USD)[0]?.day].filter((d) => d !== undefined).sort()[0];
  return [...ledgerDays, ...weekdaysFrom(oldestKnown, need.today)];
}

async function archived(fetchFn: typeof globalThis.fetch, day: Day) {
  const url = archiveUrl(day);
  const res = await fetchFn(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 404) {
    return 'none';
  }
  if (!res.ok) {
    throw new Error(`${url} answered ${res.status}`);
  }
  return parseTcmb(await res.text());
}

export async function fetchRates(s: MarketDb, fetch: typeof globalThis.fetch, days: Day[], budget = Infinity) {
  const known = new Set(s.points(FX_SERIES.USD).map((p) => p.day));
  const failures = keepGoing();
  const failed = new Set<Day>();
  let asked = 0;
  for (const day of days) {
    for (let d = unknownFor(s, known, day); d !== null && asked < budget && !failed.has(d); d = unknownFor(s, known, day)) {
      asked++;
      const b = await failures.attempt(archived(fetch, d));
      if (b === null) {
        s.strike(FX_SERIES.USD, d);
        failed.add(d);
        continue;
      }
      if (b === 'none') {
        s.putMiss(FX_SERIES.USD, d);
        continue;
      }
      store(s, b);
      known.add(b.day);
      if (b.day !== d) {
        s.putMiss(FX_SERIES.USD, d);
      }
    }
  }
  failures.rethrow();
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
    await fetchRates(s, fetch, wantedDays(s, need), RATES_PER_PULL);
    return latest.day;
  },
};
