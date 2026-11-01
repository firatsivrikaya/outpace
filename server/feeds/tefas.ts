import { parseAssetId, parseDay, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, keepGoing, type Feed } from './feed.ts';

const URL = 'https://www.tefas.gov.tr/api/funds/fonFiyatBilgiGetir';
// In months. 60 is the longest the API answers; 120 comes back with no rows.
const PERIOD = 60;

// Stands in for a lira deposit: rates reach it directly, and TEFAS publishes its price daily.
export const MONEY_MARKET = 'GTL';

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
    const failures = keepGoing();
    for (const fund of need.funds) {
      const answer = await failures.attempt(
        fetchOk(fetch, URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fonKodu: fund, dil: 'TR', periyod: PERIOD }),
        })
          .then((res) => res.json())
          .then((body: unknown) => {
            const empty = ((body as { resultList?: unknown[] | null }).resultList ?? []).length === 0;
            return { body, points: empty ? [] : parseTefas(body) };
          }),
      );
      if (answer === null) {
        continue;
      }
      const { body, points } = answer;
      // A mistyped or closed fund answers with nothing. It shows as unpriced, and the others still update.
      if (points.length === 0) {
        store.putMiss(seriesOf(fund), need.today);
        continue;
      }
      store.putPoints(seriesOf(fund), points);
      // A fund is known by its code until TEFAS has answered for it, which also proves the code is real.
      const id = parseAssetId(seriesOf(fund));
      const asset = store.asset(id);
      const answered = (body as { resultList: { fonUnvan?: unknown }[] }).resultList[0].fonUnvan;
      const name = typeof answered === 'string' && answered ? answered : fund;
      if (!asset || asset.names.en === fund) {
        store.putAsset({ id, market: 'TEFAS', symbol: fund, quote: 'TRY', unit: 'share', names: { en: name, tr: name }, priceSeries: id });
      }
      const last = points.reduce((max, p) => (p.day > max ? p.day : max), points[0].day);
      newest.push(last);
    }
    failures.rethrow();
    return newest.sort().at(-1) ?? null;
  },
};
