import { addMonths, parseDay } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

export const CPI_SERIES = 'CPI:TUFE';
const URL = 'https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Enflasyon+Verileri/Tuketici+Fiyatlari';

// Rows of [MM-YYYY, annual %, monthly %], newest first. The index is 100 on the 1st of the first month and each
// month's change lands on the 1st of the next, so the level on a day is what that day's lira buys.
export function parseCpi(html: string): Point[] {
  const rows = [...html.matchAll(/<tr[^>]*>\s*<td[^>]*>\s*(\d{2})-(\d{4})\s*<\/td>\s*<td[^>]*>\s*(-?[\d.]+)\s*<\/td>\s*<td[^>]*>\s*(-?[\d.]+)\s*<\/td>/g)]
    .map((m) => ({ month: parseDay(`${m[2]}-${m[1]}-01`), monthly: Number(m[4]) }))
    .sort((a, b) => (a.month < b.month ? -1 : 1));
  if (rows.length === 0) {
    throw new Error('TCMB CPI table has no rows');
  }
  const points: Point[] = [{ day: rows[0].month, bid: 100 }];
  for (const [i, r] of rows.entries()) {
    if (i > 0 && addMonths(rows[i - 1].month, 1) !== r.month) {
      throw new Error(`TCMB CPI table skips from ${rows[i - 1].month} to ${r.month}`);
    }
    points.push({ day: addMonths(r.month, 1), bid: points[i].bid * (1 + r.monthly / 100) });
  }
  return points;
}

export const cpi: Feed = {
  id: 'cpi',
  names: { en: 'Turkish CPI (TCMB)', tr: 'TÜFE (TCMB)' },
  ttl: 6 * 60 * 60_000,
  // September's figure lands on 3 October as the level for 1 October, so it is current until early November.
  lag: 36,
  async pull({ store, fetch }) {
    const points = parseCpi(await (await fetchOk(fetch, URL)).text());
    store.putPoints(CPI_SERIES, points);
    return points.at(-1)!.day;
  },
};
