import type { Day } from '../domain.ts';
import { earliest, pullStart, startsAfter, type Feed } from './feed.ts';
import { klinePages } from './gold.ts';

const cryptoSeriesOf = (symbol: string) => `CRYPTO:${symbol}`;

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
      for await (const points of klinePages(fetch, `${symbol}USDT`, start)) {
        store.putPoints(cryptoSeriesOf(symbol), points);
      }
      // A coin that started after the ledger's first day can't go back further, so don't keep asking.
      if (startsAfter(store, cryptoSeriesOf(symbol), start)) {
        store.putMiss(cryptoSeriesOf(symbol), need.today);
      }
      newest.push(store.points(cryptoSeriesOf(symbol)).at(-1)!.day);
    }
    return newest.sort()[0] ?? null;
  },
};
