import { addDays, msOfDay, type Day } from '../domain.ts';
import { fetchOk, type Feed } from './feed.ts';
import { parseKlines } from './gold.ts';

export const cryptoSeriesOf = (symbol: string) => `CRYPTO:${symbol}`;

const PAGE = 1000;
// A close before the oldest day anyone needs, so that day has a price to look back on.
const MARGIN = 10;

// Binance's USDT pairs, with USDT standing in for the dollar.
export const crypto: Feed = {
  id: 'crypto',
  names: { en: 'Crypto (Binance)', tr: 'Kripto (Binance)' },
  ttl: 15 * 60_000,
  lag: 1,
  wants: ({ store, need }) => {
    const earliest = need.days.reduce((min, d) => (d < min ? d : min), need.today);
    return need.crypto.some((s) => (store.points(cryptoSeriesOf(s))[0]?.day ?? '9999') > earliest && !store.missed(cryptoSeriesOf(s), need.today));
  },
  async pull({ store, fetch, need }) {
    const newest: Day[] = [];
    const start = addDays(need.days.reduce((min, d) => (d < min ? d : min), need.today), -MARGIN);
    for (const symbol of need.crypto) {
      let from = start;
      for (;;) {
        const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}USDT&interval=1d&startTime=${msOfDay(from)}&limit=${PAGE}`;
        const points = parseKlines(await (await fetchOk(fetch, url)).json());
        store.putPoints(cryptoSeriesOf(symbol), points);
        // A coin that started after the ledger's first day can't go back further, so don't keep asking.
        if ((store.points(cryptoSeriesOf(symbol))[0]?.day ?? '9999') > start) {
          store.putMiss(cryptoSeriesOf(symbol), need.today);
        }
        if (points.length < PAGE) {
          break;
        }
        from = addDays(points.at(-1)!.day, 1);
      }
      newest.push(store.points(cryptoSeriesOf(symbol)).at(-1)!.day);
    }
    return newest.sort()[0] ?? null;
  },
};
