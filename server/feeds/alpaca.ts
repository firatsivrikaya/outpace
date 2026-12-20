import { parseAssetId, parseDay, type Asset } from '../domain.ts';
import type { Point } from '../series.ts';
import { asList, asNumber, asObject, asPositive, asText, fetchOk, pullStart, startsAfter, LIVE_TTL, type Feed } from './feed.ts';

// The two funds that stand in for the S&P 500 and the Nasdaq 100.
// Very short US Treasury bills, which stand in for what idle dollars earn.
export const DOLLAR_MONEY_MARKET = 'BIL';
const BENCH_SYMBOLS = ['SPY', 'QQQ', DOLLAR_MONEY_MARKET] as const;
export const closesOf = (symbol: string) => `ALPACA:${symbol}:close`;
export const dividendsOf = (symbol: string) => `ALPACA:${symbol}:div`;
export const splitsOf = (symbol: string) => `ALPACA:${symbol}:split`;

const DATA = 'https://data.alpaca.markets';

const tokenOf = (raw: unknown) => (raw === null || raw === undefined || raw === '' ? null : asText(raw, 'Alpaca page token'));

// Raw closes, not adjusted ones: providers rewrite adjusted history after every dividend.
export function parseBars(body: unknown): { bars: Record<string, Point[]>; next: string | null } {
  const answer = asObject(body, 'Alpaca bars answer');
  const closes = (symbol: string, rows: unknown) =>
    asList(rows, `Alpaca bars for ${symbol}`).map((raw) => {
      const r = asObject(raw, `Alpaca bar for ${symbol}`);
      const when = asText(r.t, `Alpaca bar time for ${symbol}`);
      return { day: parseDay(when.slice(0, 10)), bid: asPositive(r.c, `Alpaca close for ${symbol} on ${when}`) };
    });
  return {
    bars: Object.fromEntries(Object.entries(asObject(answer.bars, 'Alpaca bars')).map(([symbol, rows]) => [symbol, closes(symbol, rows)])),
    next: tokenOf(answer.next_page_token),
  };
}

export function parseActions(body: unknown): { dividends: Record<string, Point[]>; splits: Record<string, Point[]>; next: string | null } {
  const answer = asObject(body, 'Alpaca corporate actions answer');
  const actions = asObject(answer.corporate_actions ?? {}, 'Alpaca corporate actions');
  const rows = (kind: string) =>
    asList(actions[kind] ?? [], `Alpaca ${kind}`).map((raw) => {
      const r = asObject(raw, `Alpaca ${kind} row`);
      const symbol = asText(r.symbol, `Alpaca ${kind} symbol`);
      return { symbol, day: parseDay(asText(r.ex_date, `Alpaca ${kind} date for ${symbol}`)), rate: r.rate, ratio: [r.new_rate, r.old_rate] };
    });
  const dividends: Record<string, Point[]> = {};
  for (const r of rows('cash_dividends')) {
    (dividends[r.symbol] ??= []).push({ day: r.day, bid: asPositive(r.rate, `Alpaca dividend for ${r.symbol} on ${r.day}`) });
  }
  const splits: Record<string, Point[]> = {};
  for (const r of [...rows('forward_splits'), ...rows('reverse_splits')]) {
    const what = `Alpaca split for ${r.symbol} on ${r.day}`;
    (splits[r.symbol] ??= []).push({ day: r.day, bid: asPositive(r.ratio[0], what) / asPositive(r.ratio[1], what) });
  }
  return { dividends, splits, next: tokenOf(answer.next_page_token) };
}

const symbolsOf = (stocks: string[]) => [...new Set([...BENCH_SYMBOLS, ...stocks])];

const MARKETS: Record<string, string> = { NASDAQ: 'NASDAQ', NYSE: 'NYSE', ARCA: 'NYSEARCA', AMEX: 'AMEX', BATS: 'BATS' };

export function parseCatalog(body: unknown): Asset[] {
  return asList(body, 'Alpaca asset list').flatMap((raw) => {
    const { symbol, name, exchange, class: kind } = asObject(raw, 'Alpaca asset');
    const market = MARKETS[String(exchange)];
    if (!market || kind !== 'us_equity' || typeof symbol !== 'string' || !/^[A-Z0-9.]+$/.test(symbol) || typeof name !== 'string' || !name) {
      return [];
    }
    return [{ id: parseAssetId(`${market}:${symbol}`), market, symbol, quote: 'USD', unit: 'share' as const, names: { en: name, tr: name }, priceSeries: closesOf(symbol) }];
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

async function* pages<T extends { next: string | null }>(fetchFn: typeof fetch, url: string, headers: Record<string, string>, parse: (body: unknown) => T) {
  let token: string | null = null;
  do {
    const page: T = parse(await (await fetchOk(fetchFn, token ? `${url}&page_token=${token}` : url, { headers })).json());
    yield page;
    token = page.next;
  } while (token);
}

export const alpaca: Feed = {
  id: 'alpaca',
  names: { en: 'Alpaca (US stocks)', tr: 'Alpaca (ABD hisseleri)' },
  ttl: 5 * 60_000,
  // A Monday close covers a long weekend; the newest bar can trail today by up to four days.
  lag: 4,
  wants({ store, need }) {
    // A stock Alpaca has no bars for is marked missed for the day, so it isn't asked for again every minute.
    const unpriced = need.stocks.some((s) => store.points(closesOf(s)).length === 0 && !store.missed(closesOf(s), need.today));
    return unpriced || startsAfter(store, closesOf('SPY'), pullStart(need));
  },
  async pull({ store, fetch, need }) {
    const headers = keys();
    const start = pullStart(need);
    const symbols = symbolsOf(need.stocks).join(',');

    const closes = `${DATA}/v2/stocks/bars?symbols=${symbols}&timeframe=1Day&start=${start}&adjustment=raw&feed=sip&limit=10000`;
    for await (const { bars } of pages(fetch, closes, headers, parseBars)) {
      for (const [symbol, points] of Object.entries(bars)) {
        store.putPoints(closesOf(symbol), points);
      }
    }
    for (const symbol of need.stocks) {
      if (store.points(closesOf(symbol)).length === 0) {
        store.putMiss(closesOf(symbol), need.today);
      }
    }

    const actions = `${DATA}/v1/corporate-actions?symbols=${symbols}&types=cash_dividend,forward_split,reverse_split&start=${start}&end=${need.today}&limit=1000`;
    for await (const { dividends, splits } of pages(fetch, actions, headers, parseActions)) {
      for (const [symbol, points] of Object.entries(dividends)) {
        store.putPoints(dividendsOf(symbol), points);
      }
      for (const [symbol, points] of Object.entries(splits)) {
        store.putPoints(splitsOf(symbol), points);
      }
    }

    // SPY trades every session, and a delisted stock's last bar says nothing about the source.
    return store.points(closesOf('SPY')).at(-1)?.day ?? null;
  },
};

const liveOf = (symbol: string) => `ALPACA:${symbol}:live`;

const REGULAR = [9.5 * 60, 16 * 60];
// Tickr's window: pre-market opens at 4 am and the last after-hours prints land 15 minutes past 8 pm.
const EXTENDED = [4 * 60, 20 * 60 + 15];

type Snapshot = { latestTrade?: { p: number; t: string }; dailyBar?: { c: number; t?: string } };

function timeOf(raw: unknown, what: string) {
  const t = asText(raw, what);
  if (Number.isNaN(Date.parse(t))) {
    throw new Error(`${what} is not a time: ${t}`);
  }
  return t;
}

function parseSnapshot(raw: unknown, symbol: string): Snapshot {
  const { latestTrade, dailyBar } = asObject(raw, `Alpaca snapshot for ${symbol}`);
  const trade = latestTrade == null ? null : asObject(latestTrade, `Alpaca trade for ${symbol}`);
  const bar = dailyBar == null ? null : asObject(dailyBar, `Alpaca daily bar for ${symbol}`);
  return {
    ...(trade ? { latestTrade: { p: asNumber(trade.p, `Alpaca trade price for ${symbol}`), t: timeOf(trade.t, `Alpaca trade time for ${symbol}`) } } : {}),
    ...(bar ? { dailyBar: { c: asNumber(bar.c, `Alpaca daily close for ${symbol}`), ...(bar.t == null ? {} : { t: timeOf(bar.t, `Alpaca daily bar time for ${symbol}`) }) } } : {}),
  };
}

export function parseSnapshots(body: unknown): Record<string, Snapshot> {
  return Object.fromEntries(Object.entries(asObject(body, 'Alpaca snapshots')).flatMap(([symbol, raw]) => (raw == null ? [] : [[symbol, parseSnapshot(raw, symbol)]])));
}

export const isTradingDay = (body: unknown) => asList(body, 'Alpaca calendar').length > 0;

function newYorkClock(now: number) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, minute: Number(part('hour')) * 60 + Number(part('minute')) };
}

// Which snapshot feeds to read, the same way tickr does on the free plan. While the market is open IEX is real time,
// but outside regular hours few stocks trade there, so the full market 15 minutes late fills in. With the market
// shut IEX's last trade can differ from the close everyone shows, so the full market leads, and overnight trades on
// Blue Ocean come after it.
export function feedsAt(minute: number, tradingDay: boolean): string[] {
  if (tradingDay && minute >= EXTENDED[0] && minute < EXTENDED[1]) {
    return minute >= REGULAR[0] && minute < REGULAR[1] ? ['iex'] : ['iex', 'delayed_sip'];
  }
  return ['delayed_sip', 'overnight'];
}

// The first feed's trade unless a later feed has a newer one, falling back to the day's close.
export function latestPrice(snapshots: (Snapshot | undefined)[]) {
  const trades = snapshots.flatMap((s) => (s?.latestTrade ? [s.latestTrade] : []));
  const newest = trades.reduce<{ p: number; t: string } | null>((best, t) => (best === null || Date.parse(t.t) > Date.parse(best.t) ? t : best), null);
  return newest?.p ?? snapshots[0]?.dailyBar?.c ?? null;
}

const tradedOn = (snapshots: (Snapshot | undefined)[]) => {
  const newest = snapshots.flatMap((s) => [s?.latestTrade?.t ?? s?.dailyBar?.t ?? []].flat()).map((t) => Date.parse(t)).sort((a, b) => a - b).at(-1);
  return newest === undefined ? null : parseDay(newYorkClock(newest).date);
};

// The latest trade for each stock, which is the price a broker shows. Daily closes stay in their own series.
export const quotes: Feed = {
  id: 'quotes',
  names: { en: 'US stock quotes', tr: 'ABD hisse fiyatları' },
  ttl: LIVE_TTL,
  lag: 4,
  async pull({ store, fetch, need }) {
    if (need.stocks.length === 0) {
      return null;
    }
    const headers = keys();
    const now = Date.now();
    const { date, minute } = newYorkClock(now);
    const tradingDay = isTradingDay(await (await fetchOk(fetch, `https://paper-api.alpaca.markets/v2/calendar?start=${date}&end=${date}`, { headers })).json());
    const symbols = need.stocks.join(',');
    const read = async (feed: string) => {
      const res = await fetchOk(fetch, `${DATA}/v2/stocks/snapshots?symbols=${symbols}&feed=${feed}`, { headers });
      return parseSnapshots(await res.json());
    };
    const feeds = await Promise.all(feedsAt(minute, tradingDay).map(read));
    let priced = false;
    for (const symbol of need.stocks) {
      const snapshots = feeds.map((f) => f[symbol]);
      const bid = latestPrice(snapshots);
      if (bid !== null && bid > 0) {
        store.putPoints(liveOf(symbol), [{ day: tradedOn(snapshots) ?? need.today, bid }]);
        priced = true;
      }
    }
    return priced ? need.today : null;
  },
};
