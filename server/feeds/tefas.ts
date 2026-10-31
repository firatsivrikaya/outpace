import { parseAssetId, parseDay, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

const URL = 'https://www.tefas.gov.tr/api/funds/fonFiyatBilgiGetir';
// In months. 60 is the longest the API answers; 120 comes back with no rows.
const PERIOD = 60;

export const seriesOf = (fund: string) => `TEFAS:${fund}`;

export function parseTefas(body: unknown): Point[] {
  const rows = (body as { resultList?: { tarih?: unknown; fiyat?: unknown }[] | null }).resultList;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('TEFAS returned no prices');
  }
  return rows.map((r) => {
    const bid = Number(r.fiyat);
    if (!(bid > 0)) {
      throw new Error(`TEFAS price ${String(r.fiyat)} on ${String(r.tarih)}`);
    }
    return { day: parseDay(String(r.tarih)), bid };
  });
}

export const tefas: Feed = {
  id: 'tefas',
  names: { en: 'TEFAS', tr: 'TEFAS' },
  ttl: 60 * 60_000,
  lag: 1,
  wants: ({ store, need }) => need.funds.some((f) => store.points(seriesOf(f)).length === 0 && !store.missed(seriesOf(f), need.today)),
  async pull({ store, fetch, need }) {
    const newest: Day[] = [];
    for (const fund of need.funds) {
      const res = await fetchOk(fetch, URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fonKodu: fund, dil: 'TR', periyod: PERIOD }),
      });
      const body: unknown = await res.json();
      // A mistyped or closed fund answers with nothing. It shows as unpriced, and the others still update.
      if (((body as { resultList?: unknown[] | null }).resultList ?? []).length === 0) {
        store.putMiss(seriesOf(fund), need.today);
        continue;
      }
      const points = parseTefas(body);
      store.putPoints(seriesOf(fund), points);
      // A fund is added by its code, so TEFAS supplies its name on the first fetch.
      const asset = store.asset(parseAssetId(seriesOf(fund)));
      const name = (body as { resultList: { fonUnvan?: unknown }[] }).resultList[0].fonUnvan;
      if (asset && asset.names.en === fund && typeof name === 'string' && name) {
        store.putAsset({ ...asset, names: { en: name, tr: name } });
      }
      const last = points.reduce((max, p) => (p.day > max ? p.day : max), points[0].day);
      newest.push(last);
    }
    // The source is only as current as its most behind fund.
    return newest.sort()[0] ?? null;
  },
};
