import type { Day } from '../domain.ts';
import { earliest, keepGoing, pullStart, startsAfter, type Feed } from './feed.ts';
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
    const start = pullStart(need);
    const failures = keepGoing();
    const pullCoin = async (symbol: string) => {
      const id = cryptoSeriesOf(symbol);
      for await (const points of klinePages(fetch, `${symbol}USDT`, start)) {
        store.putPoints(id, points);
      }
      // A coin that started after the ledger's first day can't go back further, so don't keep asking.
      if (startsAfter(store, id, start)) {
        store.putMiss(id, need.today);
      }
    };
    const newest: Day[] = [];
    for (const symbol of need.crypto) {
      await failures.attempt(pullCoin(symbol));
      const last = store.points(cryptoSeriesOf(symbol)).at(-1)?.day;
      if (last) {
        newest.push(last);
      }
    }
    failures.rethrow();
    return newest.sort().at(-1) ?? null;
  },
};
