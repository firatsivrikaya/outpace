import { addDays, parseDay, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

export const bistSeriesOf = (symbol: string) => `BIST:${symbol}`;
export const bistSplitsOf = (symbol: string) => `BIST:${symbol}:split`;

const URL = 'https://www.isyatirim.com.tr/_layouts/15/Isyatirim.Website/Common/Data.aspx/HisseTekil';
// A close before the oldest day anyone needs, so that day has a price to look back on.
const MARGIN = 10;
// The adjusted price moves against the raw one for dividends too. A jump this large is a bonus issue: dividends of
// 10% in a day are rare enough that treating one as a split is the smaller error.
const SPLIT_JUMP = 1.1;

type Row = { HGDG_TARIH?: unknown; HG_KAPANIS?: unknown; HGDG_KAPANIS?: unknown };

const isoOf = (s: string) => parseDay(s.split('-').reverse().join('-'));
const localOf = (d: Day) => d.split('-').reverse().join('-');

// HG_KAPANIS is the close as traded; HGDG_KAPANIS is rewritten after every corporate action, so it is only read for
// what its gap to the raw close reveals. The exchange publishes no bonus issues in a form this feed can use.
export function parseBist(body: unknown): { closes: Point[]; splits: Point[] } {
  const rows = (body as { value?: Row[] | null }).value;
  if (!Array.isArray(rows)) {
    throw new Error('İş Yatırım returned no prices');
  }
  const closes: Point[] = [];
  const splits: Point[] = [];
  let lastFactor: number | null = null;
  for (const r of rows) {
    const bid = Number(r.HG_KAPANIS);
    const adjusted = Number(r.HGDG_KAPANIS);
    if (!(bid > 0 && adjusted > 0)) {
      throw new Error(`İş Yatırım close ${String(r.HG_KAPANIS)} on ${String(r.HGDG_TARIH)}`);
    }
    const day = isoOf(String(r.HGDG_TARIH));
    closes.push({ day, bid });
    const factor = adjusted / bid;
    if (lastFactor !== null && factor / lastFactor >= SPLIT_JUMP) {
      splits.push({ day, bid: factor / lastFactor });
    }
    lastFactor = factor;
  }
  return { closes, splits };
}

const startOf = (days: Day[]) => addDays(days.reduce((min, d) => (d < min ? d : min)), -MARGIN);

export const bist: Feed = {
  id: 'bist',
  names: { en: 'İş Yatırım', tr: 'İş Yatırım' },
  ttl: 60 * 60_000,
  // Closes publish after the session and skip weekends and holidays.
  lag: 4,
  wants: ({ store, need }) => need.bist.some((s) => store.points(bistSeriesOf(s)).length === 0 && !store.missed(bistSeriesOf(s), need.today)),
  async pull({ store, fetch, need }) {
    const newest: Day[] = [];
    const start = localOf(startOf([...need.days, need.today]));
    for (const symbol of need.bist) {
      const url = `${URL}?hisse=${encodeURIComponent(symbol)}&startdate=${start}&enddate=${localOf(need.today)}`;
      const { closes, splits } = parseBist(await (await fetchOk(fetch, url)).json());
      if (closes.length === 0) {
        store.putMiss(bistSeriesOf(symbol), need.today);
        continue;
      }
      store.putPoints(bistSeriesOf(symbol), closes);
      store.putPoints(bistSplitsOf(symbol), splits);
      newest.push(closes.at(-1)!.day);
    }
    return newest.sort()[0] ?? null;
  },
};
