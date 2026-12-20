import type { Day } from '../domain.ts';
import { earliest, keepGoing, pullStart, startsAfter, LIVE_TTL, type Feed } from './feed.ts';
import { klinePages } from './gold.ts';

const cryptoSeriesOf = (symbol: string) => `CRYPTO:${symbol}`;

// Binance's USDT pairs, with USDT standing in for the dollar.
export const crypto: Feed = {
  id: 'crypto',
  names: { en: 'Crypto (Binance)', tr: 'Kripto (Binance)' },
  // Today's daily candle is still open, so its close is the coin's latest price.
  ttl: LIVE_TTL,
  lag: 1,
  wants: ({ store, need }) => need.crypto.some((s) => startsAfter(store, cryptoSeriesOf(s), earliest(need)) && !store.missed(cryptoSeriesOf(s), need.today)),
  async pull({ store, fetch, need }) {
    const start = pullStart(need);
    const failures = keepGoing();
    const pullCoin = async (symbol: string) => {
      const id = cryptoSeriesOf(symbol);
      // Once the history is in, only the newest day can still change.
      const from = startsAfter(store, id, start) ? start : store.points(id).at(-1)!.day;
      for await (const points of klinePages(fetch, `${symbol}USDT`, from)) {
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
