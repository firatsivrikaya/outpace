import { addDays, parseAssetId, parseDay, type Asset, type Day } from '../domain.ts';
import type { Point } from '../series.ts';
import { fetchOk, type Feed } from './feed.ts';

// The two funds that stand in for the S&P 500 and the Nasdaq 100.
export const BENCH_SYMBOLS = ['SPY', 'QQQ'] as const;
export const closesOf = (symbol: string) => `ALPACA:${symbol}:close`;
export const dividendsOf = (symbol: string) => `ALPACA:${symbol}:div`;
export const splitsOf = (symbol: string) => `ALPACA:${symbol}:split`;

const DATA = 'https://data.alpaca.markets';
// Bars before the oldest day anyone needs, so that day has a close to look back on.
const MARGIN = 10;

type Bars = { bars?: Record<string, { t: string; c: number }[]>; next_page_token?: string | null };
type Split = { symbol: string; ex_date: string; new_rate: number; old_rate: number };
type Actions = {
  corporate_actions?: { cash_dividends?: { symbol: string; ex_date: string; rate: number }[]; forward_splits?: Split[]; reverse_splits?: Split[] };
  next_page_token?: string | null;
};

// Raw closes, not adjusted ones: providers rewrite adjusted history after every dividend.
export function parseBars(body: unknown): Record<string, Point[]> {
  const bars = (body as Bars).bars;
  if (!bars) {
    throw new Error('Alpaca returned no bars');
  }
  return Object.fromEntries(
    Object.entries(bars).map(([symbol, rows]) => [
      symbol,
      rows.map((r) => {
        if (!(r.c > 0)) {
          throw new Error(`Alpaca close ${r.c} for ${symbol} on ${r.t}`);
        }
        return { day: parseDay(r.t.slice(0, 10)), bid: r.c };
      }),
    ]),
  );
}

export function parseDividends(body: unknown): Record<string, Point[]> {
  const rows = (body as Actions).corporate_actions?.cash_dividends ?? [];
  const out: Record<string, Point[]> = {};
  for (const r of rows) {
    if (!(r.rate > 0)) {
      throw new Error(`Alpaca dividend ${r.rate} for ${r.symbol} on ${r.ex_date}`);
    }
    (out[r.symbol] ??= []).push({ day: parseDay(r.ex_date), bid: r.rate });
  }
  return out;
}

export function parseSplits(body: unknown): Record<string, Point[]> {
  const actions = (body as Actions).corporate_actions;
  const out: Record<string, Point[]> = {};
  for (const r of [...(actions?.forward_splits ?? []), ...(actions?.reverse_splits ?? [])]) {
    if (!(r.new_rate > 0 && r.old_rate > 0)) {
      throw new Error(`Alpaca split ${r.new_rate}:${r.old_rate} for ${r.symbol} on ${r.ex_date}`);
    }
    (out[r.symbol] ??= []).push({ day: parseDay(r.ex_date), bid: r.new_rate / r.old_rate });
  }
  return out;
}

const symbolsOf = (stocks: string[]) => [...new Set([...BENCH_SYMBOLS, ...stocks])];

const MARKETS: Record<string, string> = { NASDAQ: 'NASDAQ', NYSE: 'NYSE', ARCA: 'NYSEARCA', AMEX: 'AMEX', BATS: 'BATS' };

export function parseCatalog(body: unknown): Asset[] {
  return (body as { symbol: string; name: string; exchange: string; class: string }[]).flatMap((r) => {
    const market = MARKETS[r.exchange];
    if (!market || r.class !== 'us_equity' || !/^[A-Z0-9.]+$/.test(r.symbol)) {
      return [];
    }
    return [{ id: parseAssetId(`${market}:${r.symbol}`), market, symbol: r.symbol, quote: 'USD', unit: 'share' as const, names: { en: r.name, tr: r.name }, priceSeries: closesOf(r.symbol) }];
  });
}

// The whole US stock list, downloaded in one piece so that finding a ticker's market tells Alpaca nothing about
// what anyone holds. Keys are Alpaca's paper-trading ones, which answer on this host for reference data.
export const catalog: Feed = {
  id: 'catalog',
  names: { en: 'US stock list', tr: 'ABD hisse listesi' },
  ttl: 24 * 60 * 60_000,
  lag: 7,
  async pull({ store, fetch }) {
    const res = await fetchOk(fetch, 'https://paper-api.alpaca.markets/v2/assets?status=active&asset_class=us_equity', { headers: keys() });
    store.putAssets(parseCatalog(await res.json()));
    return null;
  },
};

function keys() {
  const id = process.env.ALPACA_KEY_ID;
  const secret = process.env.ALPACA_SECRET_KEY;
  if (!id || !secret) {
    throw new Error('ALPACA_KEY_ID and ALPACA_SECRET_KEY are not set');
  }
  return { 'APCA-API-KEY-ID': id, 'APCA-API-SECRET-KEY': secret };
}

const startOf = (days: Day[]) => addDays(days.reduce((min, d) => (d < min ? d : min)), -MARGIN);

export const alpaca: Feed = {
  id: 'alpaca',
  names: { en: 'Alpaca (S&P 500, Nasdaq 100)', tr: 'Alpaca (S&P 500, Nasdaq 100)' },
  ttl: 60 * 60_000,
  // A Monday close covers a long weekend; the newest bar can trail today by up to four days.
  lag: 4,
  wants({ store, need }) {
    const first = store.points(closesOf('SPY'))[0]?.day;
    // A stock Alpaca has no bars for is marked missed for the day, so it isn't asked for again every minute.
    const unpriced = need.stocks.some((s) => store.points(closesOf(s)).length === 0 && !store.missed(closesOf(s), need.today));
    return unpriced || first === undefined || first > startOf([...need.days, need.today]);
  },
  async pull({ store, fetch, need }) {
    const headers = keys();
    const start = startOf([...need.days, need.today]);
    const symbols = symbolsOf(need.stocks).join(',');

    let newest = null as Day | null;
    let page: string | null | undefined;
    do {
      const token = page ? `&page_token=${page}` : '';
      const url = `${DATA}/v2/stocks/bars?symbols=${symbols}&timeframe=1Day&start=${start}&adjustment=raw&feed=sip&limit=10000${token}`;
      const body = (await (await fetchOk(fetch, url, { headers })).json()) as Bars;
      for (const [symbol, points] of Object.entries(parseBars(body))) {
        store.putPoints(closesOf(symbol), points);
        const last = points.at(-1)?.day ?? null;
        newest = last && (newest === null || last < newest) ? last : newest;
      }
      page = body.next_page_token;
    } while (page);
    for (const symbol of need.stocks) {
      if (store.points(closesOf(symbol)).length === 0) {
        store.putMiss(closesOf(symbol), need.today);
      }
    }

    page = undefined;
    do {
      const token = page ? `&page_token=${page}` : '';
      const url = `${DATA}/v1/corporate-actions?symbols=${symbols}&types=cash_dividend,forward_split,reverse_split&start=${start}&end=${need.today}&limit=1000${token}`;
      const body = (await (await fetchOk(fetch, url, { headers })).json()) as Actions;
      for (const [symbol, points] of Object.entries(parseDividends(body))) {
        store.putPoints(dividendsOf(symbol), points);
      }
      for (const [symbol, points] of Object.entries(parseSplits(body))) {
        store.putPoints(splitsOf(symbol), points);
      }
      page = body.next_page_token;
    } while (page);

    return newest;
  },
};
