import type { MarketDb } from './db.ts';
import { BUILT_IN_ASSETS, type Asset } from './domain.ts';
import type { AssetView } from '../shared/view.ts';

const fold = (s: string) =>
  s
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

export function searchAssets(store: MarketDb, q: string, limit = 50): AssetView[] {
  const needle = fold(q.trim());
  const rank = (a: Asset) => {
    const symbol = fold(a.symbol);
    const tickers = [symbol, ...(a.aliases ?? []).map(fold)];
    if (tickers.includes(needle)) {
      return 0;
    }
    if (tickers.some((ticker) => ticker.startsWith(needle))) {
      return 1;
    }
    return symbol.includes(needle) || fold(a.names.en).includes(needle) || fold(a.names.tr).includes(needle) ? 2 : 3;
  };
  const all = [...BUILT_IN_ASSETS, ...store.assets()];
  const builtIn = new Set<string>(BUILT_IN_ASSETS.map((a) => a.id));
  // On an exact ticker, a built-in asset comes before a stock that shares the word.
  const exactFirst = (r: number, a: Asset) => (r === 0 && !builtIn.has(a.id) ? 1 : 0);
  const known = new Set<string>();
  return all
    .filter((a) => !known.has(a.id) && known.add(a.id))
    .map((a) => ({ a, r: rank(a) }))
    .filter(({ r }) => r < 3)
    .sort((x, y) => x.r - y.r || exactFirst(x.r, x.a) - exactFirst(y.r, y.a) || x.a.symbol.localeCompare(y.a.symbol))
    .slice(0, limit)
    .map(({ a }) => ({ id: a.id, market: a.market, symbol: a.symbol, quote: a.quote, names: a.names }));
}
