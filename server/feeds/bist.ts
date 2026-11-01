import { addDays, parseDay, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, type Feed, type Need } from './feed.ts';

export const bistSeriesOf = (symbol: string) => `BIST:${symbol}`;
export const bistSplitsOf = (symbol: string) => `BIST:${symbol}:split`;

const URL = 'https://www.isyatirim.com.tr/_layouts/15/Isyatirim.Website/Common/Data.aspx/HisseTekil';
// A close before the oldest day anyone needs, so that day has a price to look back on.
const MARGIN = 10;
// The adjusted price moves against the raw one for dividends too. A jump this large is a bonus issue: dividends of
// 10% in a day are rare enough that treating one as a split is the smaller error.
const SPLIT_JUMP = 1.1;

type Row = { END_DEGER?: unknown; HGDG_TARIH?: unknown; HG_KAPANIS?: unknown; HGDG_KAPANIS?: unknown };

const isoOf = (s: string) => parseDay(s.split('-').reverse().join('-'));
const localOf = (d: Day) => d.split('-').reverse().join('-');

// HG_KAPANIS is the close as traded; HGDG_KAPANIS is rewritten after every corporate action, so it is only read for
// what its gap to the raw close reveals. The exchange publishes no bonus issues in a form this feed can use.
export function parseBist(body: unknown): { closes: Point[]; splits: Point[]; index: Point[] } {
  const answered = (body as { value?: Row[] | null }).value;
  if (!Array.isArray(answered)) {
    throw new Error('İş Yatırım returned no prices');
  }
  // Rows can arrive out of date order, and a bonus issue only shows between neighbouring days.
  const rows = [...answered].sort((a, b) => (isoOf(String(a.HGDG_TARIH)) < isoOf(String(b.HGDG_TARIH)) ? -1 : 1));
  const closes: Point[] = [];
  const splits: Point[] = [];
  const index: Point[] = [];
  let lastFactor: number | null = null;
  for (const r of rows) {
    if (typeof r.END_DEGER === 'number' && r.END_DEGER > 0) {
      index.push({ day: isoOf(String(r.HGDG_TARIH)), bid: r.END_DEGER });
    }
    const bid = Number(r.HG_KAPANIS);
    const adjusted = Number(r.HGDG_KAPANIS);
    // A day with no trade reads null. It isn't a price, and the rows around it still are.
    if (!(bid > 0 && adjusted > 0)) {
      continue;
    }
    const day = isoOf(String(r.HGDG_TARIH));
    closes.push({ day, bid });
    const factor = adjusted / bid;
    // A consolidation is the same jump the other way, with fewer shares than before.
    if (lastFactor !== null && (factor / lastFactor >= SPLIT_JUMP || lastFactor / factor >= SPLIT_JUMP)) {
      splits.push({ day, bid: factor / lastFactor });
    }
    lastFactor = factor;
  }
  return { closes, splits, index };
}

export const BIST_100 = 'BIST:XU100';
// Any stock's rows carry the BIST 100 close, and İş Yatırım has no row of its own for the index.
const CARRIER = 'THYAO';

const startOf = (days: Day[]) => addDays(days.reduce((min, d) => (d < min ? d : min)), -MARGIN);
// A buy dated before the stored history needs its price now, not on the next hourly pull.
const earliest = (need: Need) => need.days.reduce((min, d) => (d < min ? d : min), need.today);

export const bist: Feed = {
  id: 'bist',
  names: { en: 'İş Yatırım', tr: 'İş Yatırım' },
  ttl: 60 * 60_000,
  // Closes publish after the session and skip weekends and holidays.
  lag: 4,
  wants: ({ store, need }) => [BIST_100, ...need.bist.map(bistSeriesOf)].some((id) => (store.points(id)[0]?.day ?? '9999') > earliest(need) && !store.missed(id, need.today)),
  async pull({ store, fetch, need }) {
    const newest: Day[] = [];
    const start = localOf(startOf([...need.days, need.today]));
        let failure: unknown;
    for (const symbol of new Set([CARRIER, ...need.bist])) {
      const url = `${URL}?hisse=${encodeURIComponent(symbol)}&startdate=${start}&enddate=${localOf(need.today)}`;
      // One stock's failure mustn't cost the others their prices. The source still shows the problem afterwards.
      const answer = await fetchOk(fetch, url).then((res) => res.json()).then(parseBist).catch((e: unknown) => {
        failure = e;
        return null;
      });
      if (!answer) {
        continue;
      }
      const { closes, splits, index } = answer;
      store.putPoints(BIST_100, index);
      if (need.bist.includes(symbol)) {
        if (closes.length === 0) {
          store.putMiss(bistSeriesOf(symbol), need.today);
          continue;
        }
        store.putPoints(bistSeriesOf(symbol), closes);
        store.putPoints(bistSplitsOf(symbol), splits);
        // Listed after the ledger's first day, so that history will never come.
        if (closes[0].day > earliest(need)) {
          store.putMiss(bistSeriesOf(symbol), need.today);
        }
        newest.push(closes.at(-1)!.day);
      }
    }
    if ((store.points(BIST_100)[0]?.day ?? '9999') > earliest(need)) {
      store.putMiss(BIST_100, need.today);
    }
    if (failure) {
      throw failure;
    }
    // The market's own date: a stock that stopped trading is no sign that the source has.
    return store.points(BIST_100).at(-1)?.day ?? newest.sort().at(-1) ?? null;
  },
};
