import { addMonths, parseDay } from '../domain.ts';
import type { Point } from '../series.ts';
import { asList, asObject, asText, fetchOk, type Feed } from './feed.ts';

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
    if (!Number.isFinite(r.monthly)) {
      throw new Error(`TCMB CPI has no figure for ${r.month}`);
    }
    if (i > 0 && addMonths(rows[i - 1].month, 1) !== r.month) {
      throw new Error(`TCMB CPI table skips from ${rows[i - 1].month} to ${r.month}`);
    }
    points.push({ day: addMonths(r.month, 1), bid: points[i].bid * (1 + r.monthly / 100) });
  }
  return points;
}

// The index starts at 100 on the table's first row, so a table that starts later is on another base. Keeping what
// is stored means scaling the new points to meet it.
function onSameBase(points: readonly Point[], stored: readonly Point[]) {
  if (stored.length === 0) {
    return points;
  }
  const levels = new Map(stored.map((p) => [p.day, p.bid]));
  const shared = points.find((p) => levels.has(p.day));
  if (!shared) {
    throw new Error('The CPI table shares no month with the stored index');
  }
  const scale = levels.get(shared.day)! / shared.bid;
  return points.map((p) => ({ ...p, bid: p.bid * scale }));
}

export const cpi: Feed = {
  id: 'cpi',
  names: { en: 'Turkish CPI (TCMB)', tr: 'TÜFE (TCMB)' },
  ttl: 6 * 60 * 60_000,
  // September's figure lands on 3 October as the level for 1 October, so it is current until early November.
  lag: 36,
  async pull({ store, fetch }) {
    const points = onSameBase(parseCpi(await (await fetchOk(fetch, URL)).text()), store.points(CPI_SERIES));
    store.putPoints(CPI_SERIES, points);
    return points.at(-1)!.day;
  },
};

export const US_CPI_SERIES = 'CPI:US';
const BLS_URL = 'https://api.bls.gov/publicAPI/v1/timeseries/data/';

// A month's level lands on the 1st of the next month, as with TÜFE. BLS skips months it never collected: October
// 2025 reads "-".
export function parseUsCpi(body: unknown): Point[] {
  const results = asObject(asObject(body, 'BLS answer').Results ?? {}, 'BLS results');
  const [first] = asList(results.series ?? [], 'BLS series');
  const points = asList(asObject(first ?? {}, 'BLS series').data ?? [], 'BLS rows')
    .map((r) => asObject(r, 'BLS row'))
    .map((r) => ({ year: r.year, period: asText(r.period, 'BLS period'), value: Number(r.value) }))
    .filter((r) => /^M(0[1-9]|1[0-2])$/.test(r.period) && r.value > 0)
    .map((r) => ({ day: addMonths(parseDay(`${String(r.year)}-${r.period.slice(1)}-01`), 1), bid: r.value }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
  if (points.length === 0) {
    throw new Error('BLS answered with no CPI rows');
  }
  return points;
}

export const usCpi: Feed = {
  id: 'uscpi',
  names: { en: 'US CPI (BLS)', tr: 'ABD TÜFE (BLS)' },
  ttl: 6 * 60 * 60_000,
  lag: 45,
  async pull({ store, fetch, need }) {
    // The keyless API answers at most ten years at a time, and the store keeps what it already has.
    const year = Number(need.today.slice(0, 4));
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seriesid: ['CUUR0000SA0'], startyear: String(year - 9), endyear: String(year) }) };
    const points = parseUsCpi(await (await fetchOk(fetch, BLS_URL, init)).json());
    store.putPoints(US_CPI_SERIES, points);
    return points.at(-1)!.day;
  },
};
