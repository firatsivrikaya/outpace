import { addDays, msOfDay, type Day } from '../domain.ts';
import { earliest, fetchOk, pullStart, startsAfter, type Feed } from './feed.ts';
import { parseKlines } from './gold.ts';

const cryptoSeriesOf = (symbol: string) => `CRYPTO:${symbol}`;

const PAGE = 1000;

// Binance's USDT pairs, with USDT standing in for the dollar.
export const crypto: Feed = {
  id: 'crypto',
  names: { en: 'Crypto (Binance)', tr: 'Kripto (Binance)' },
  ttl: 15 * 60_000,
  lag: 1,
  wants: ({ store, need }) => need.crypto.some((s) => startsAfter(store, cryptoSeriesOf(s), earliest(need)) && !store.missed(cryptoSeriesOf(s), need.today)),
  async pull({ store, fetch, need }) {
    const newest: Day[] = [];
    const start = pullStart(need);
    for (const symbol of need.crypto) {
      let from = start;
      for (;;) {
        const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}USDT&interval=1d&startTime=${msOfDay(from)}&limit=${PAGE}`;
        const points = parseKlines(await (await fetchOk(fetch, url)).json());
        store.putPoints(cryptoSeriesOf(symbol), points);
        // A coin that started after the ledger's first day can't go back further, so don't keep asking.
        if (startsAfter(store, cryptoSeriesOf(symbol), start)) {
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
