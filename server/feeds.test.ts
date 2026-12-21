import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPrices, needOf, scheduler, tick } from './schedule.ts';
import { searchAssets } from './search.ts';
import { openLedger, openMarket } from './db.ts';
import type { Asset, AssetId, Day, Txn } from './domain.ts';
import { bist, parseBist } from './feeds/bist.ts';
import { alpaca, closesOf, dividendsOf, feedsAt, isTradingDay, latestPrice, quotes, parseActions, parseBars, parseCatalog, parseSnapshots, splitsOf } from './feeds/alpaca.ts';
import { cpi, CPI_SERIES, parseCpi, parseUsCpi } from './feeds/cpi.ts';
import { crypto } from './feeds/crypto.ts';
import { earliest, pullStart, refresh, startsAfter, stateOf, type Need } from './feeds/feed.ts';
import { binance, goldSeries, parseKlines, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES, parseTcmb, tcmb } from './feeds/tcmb.ts';
import { parseTefas, tefas } from './feeds/tefas.ts';
import { fundSeries, priceEditsOf, priceOn } from './pricing.ts';
import { at, series, totalReturn } from './series.ts';

const fixture = (name: string) => readFileSync(new URL(`./feeds/fixtures/${name}`, import.meta.url), 'utf8');
const d = (s: string) => s as Day;

describe('feed parsers on saved responses', () => {
  it('TEFAS: one price a day for TTE', () => {
    expect(parseTefas(JSON.parse(fixture('tefas-tte.json'))).points).toEqual([
      { day: '2026-10-26', bid: 0.996185 },
      { day: '2026-10-27', bid: 0.99785 },
      { day: '2026-10-28', bid: 0.988548 },
    ]);
    expect(parseTefas({ resultList: null }).points).toEqual([]);
  });

  it('TCMB: the bulletin date and USD and EUR forex buying and selling', () => {
    expect(parseTcmb(fixture('tcmb-today.xml'))).toEqual({
      day: '2026-10-27',
      USD: { day: '2026-10-27', bid: 49.6997, ask: 49.7892 },
      EUR: { day: '2026-10-27', bid: expect.any(Number), ask: expect.any(Number) },
    });
    const { EUR } = parseTcmb(fixture('tcmb-today.xml'));
    expect(EUR.ask).toBeGreaterThan(EUR.bid);
  });

  it('Binance: each PAXG kline is a UTC day and its close', () => {
    expect(parseKlines(JSON.parse(fixture('binance-paxg.json'))).points).toEqual([
      { day: '2025-10-28', bid: 3968.36 },
      { day: '2025-10-29', bid: 3956.23 },
      { day: '2025-10-30', bid: 4034.25 },
    ]);
  });

  it('CPI: July 1.78%, August 1.84%, September 1.84%, chained onto 100 on 1 July', () => {
    expect(parseCpi(fixture('tcmb-cpi.html'))).toEqual([
      { day: '2026-07-01', bid: 100 },
      { day: '2026-08-01', bid: expect.closeTo(101.78, 10) },
      { day: '2026-09-01', bid: expect.closeTo(101.78 * 1.0184, 10) },
      { day: '2026-10-01', bid: expect.closeTo(101.78 * 1.0184 * 1.0184, 10) },
    ]);
  });

  it('CPI: a table with a missing month is refused rather than chained wrong', () => {
    const gap = fixture('tcmb-cpi.html').replace('08-2026', '05-2026');
    expect(() => parseCpi(gap)).toThrow();
  });
});

describe('BIST', () => {
  const row = (day: string, raw: number, adjusted: number) => ({ HGDG_TARIH: day, HG_KAPANIS: raw, HGDG_KAPANIS: adjusted });

  it('keeps the close as traded, not the adjusted one', () => {
    const { closes, splits } = parseBist({ value: [row('03-06-2024', 312, 304.7879), row('04-06-2024', 315, 307.8)] });
    expect(closes).toEqual([{ day: '2024-06-03', bid: 312 }, { day: '2024-06-04', bid: 315 }]);
    expect(splits).toEqual([]);
  });

  it('reads a 100% bonus issue from the jump between raw and adjusted: 200/100 then 100/100 is 2 for 1', () => {
    const { splits } = parseBist({ value: [row('03-06-2024', 200, 100), row('04-06-2024', 100, 100)] });
    expect(splits).toEqual([{ day: '2024-06-04', bid: 2 }]);
  });

  it('does not take an ordinary dividend for a split', () => {
    expect(parseBist({ value: [row('03-06-2024', 100, 97), row('04-06-2024', 100, 100)] }).splits).toEqual([]);
  });

  it('sorts rows first, because İş Yatırım can send them out of date order and that would invent splits', () => {
    const { closes, splits } = parseBist({ value: [row('05-06-2024', 110, 55), row('03-06-2024', 100, 50), row('04-06-2024', 105, 52.5)] });
    expect(closes.map((p) => p.day)).toEqual(['2024-06-03', '2024-06-04', '2024-06-05']);
    expect(splits).toEqual([]);
  });

  it('reads a consolidation: ten shares become one, so the factor falls tenfold', () => {
    const { splits } = parseBist({ value: [row('03-06-2024', 10, 100), row('04-06-2024', 100, 100)] });
    expect(splits).toEqual([{ day: '2024-06-04', bid: 0.1 }]);
  });

  it('refuses a missing list', () => {
    expect(() => parseBist({ value: null })).toThrow();
  });

  it('skips a day with no trade and keeps the rows around it', () => {
    expect(parseBist({ value: [row('03-06-2024', 0, 0), row('04-06-2024', 10, 10)] }).closes).toEqual([{ day: '2024-06-04', bid: 10 }]);
  });
});

describe('gold products', () => {
  const usdtry = series('step', [{ day: d('2025-10-28'), bid: 42, ask: 42.1 }]);
  const xau = [{ day: d('2025-10-28'), bid: 3110.35 }];
  const gram = (3110.35 * 42) / 31.1035;

  it('gram gold is the ounce × USD/TRY bid / 31.1035', () => {
    expect(at(goldSeries('GOLD:GAUTRY', xau, usdtry), d('2025-10-28')).bid).toBeCloseTo(gram, 9);
  });

  it('a coin or bracelet is worth the pure gold in it', () => {
    expect(at(goldSeries('GOLD:CEYREK', xau, usdtry), d('2025-10-28')).bid).toBeCloseTo(gram * 1.604, 9);
    expect(at(goldSeries('GOLD:BILEZIK22', xau, usdtry), d('2025-10-28')).bid).toBeCloseTo((gram * 22) / 24, 9);
  });

  it('has one price, so no spread', () => {
    const q = at(goldSeries('GOLD:TAM', xau, usdtry), d('2025-10-28'));
    expect(q.ask).toBe(q.bid);
  });
});

describe('benchmarks', () => {
  it('Alpaca: raw closes per symbol and dividends by ex-date', () => {
    const bars = { bars: { SPY: [{ t: '2026-10-28T04:00:00Z', c: 765.1 }, { t: '2026-10-29T04:00:00Z', c: 768.27 }] } };
    expect(parseBars(bars).bars).toEqual({ SPY: [{ day: '2026-10-28', bid: 765.1 }, { day: '2026-10-29', bid: 768.27 }] });
    const actions = { corporate_actions: { cash_dividends: [{ symbol: 'QQQ', ex_date: '2026-09-22', rate: 0.68 }] } };
    expect(parseActions(actions).dividends).toEqual({ QQQ: [{ day: '2026-09-22', bid: 0.68 }] });
    expect(() => parseBars({ message: 'forbidden' })).toThrow();
  });

  it('Alpaca: a 10-for-1 split is a ratio of 10 on its ex-date, and total return looks through it', () => {
    const actions = { corporate_actions: { forward_splits: [{ symbol: 'ABC', ex_date: '2026-01-02', new_rate: 10, old_rate: 1 }] } };
    expect(parseActions(actions).splits).toEqual({ ABC: [{ day: '2026-01-02', bid: 10 }] });
    const tr = totalReturn([{ day: d('2026-01-01'), bid: 1000 }, { day: d('2026-01-02'), bid: 101 }], [], [{ day: d('2026-01-02'), bid: 10 }]);
    expect(at(tr, d('2026-01-02')).bid).toBeCloseTo(1.01, 12);
  });

  it('reads the feeds that have trades at each time of day', () => {
    expect(feedsAt(10 * 60, true)).toEqual(['iex']);
    expect(feedsAt(17 * 60, true)).toEqual(['iex', 'delayed_sip']);
    expect(feedsAt(5 * 60, true)).toEqual(['iex', 'delayed_sip']);
    expect(feedsAt(21 * 60, true)).toEqual(['delayed_sip', 'overnight']);
    expect(feedsAt(10 * 60, false)).toEqual(['delayed_sip', 'overnight']);
  });

  it('prices a stock at its newest trade across feeds, then at the day’s close', () => {
    const iex = { latestTrade: { p: 134.72, t: '2026-10-30T20:00:00Z' } };
    const late = { latestTrade: { p: 135.6, t: '2026-10-30T21:10:00Z' } };
    expect(latestPrice([iex, late])).toBe(135.6);
    expect(latestPrice([late, iex])).toBe(135.6);
    expect(latestPrice([undefined, iex])).toBe(134.72);
    expect(latestPrice([{ dailyBar: { c: 100 } }])).toBe(100);
    expect(latestPrice([undefined])).toBeNull();
    expect(parseSnapshots({ A: { latestTrade: { p: 2, t: '2026-10-30T20:00:00.123456789Z' }, dailyBar: null }, B: null })).toEqual({ A: { latestTrade: { p: 2, t: '2026-10-30T20:00:00.123456789Z' } } });
  });

  it('total return reinvests a dividend at the ex-date close: 100 → 98 with a 3 paid is +1%', () => {
    const tr = totalReturn(
      [{ day: d('2026-01-01'), bid: 100 }, { day: d('2026-01-02'), bid: 98 }, { day: d('2026-01-03'), bid: 99 }],
      [{ day: d('2026-01-02'), bid: 3 }],
    );
    expect(at(tr, d('2026-01-02')).bid).toBeCloseTo(1.01, 12);
    expect(at(tr, d('2026-01-03')).bid).toBeCloseTo((1.01 * 99) / 98, 12);
  });
});

describe('sources that answer in pages', () => {
  const need: Need = { today: d('2026-10-30'), days: [d('2026-10-20')], funds: [], stocks: [], bist: [], crypto: [] };
  const kline = (day: string, close: number) => [Date.parse(`${day}T00:00:00Z`), '0', '0', '0', String(close)];

  it('Binance: a full page asks again from the day after its last, and a short page ends it', async () => {
    const store = openMarket(':memory:');
    const full = Array.from({ length: 1000 }, (_, i) => kline(new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10), 3000));
    const asked: string[] = [];
    const fetchFn = (async (url: string) => {
      asked.push(url);
      return Response.json(asked.length === 1 ? full : [kline('2025-09-27', 3100)]);
    }) as unknown as typeof fetch;
    await refresh(binance, { store, fetch: fetchFn, need: { ...need, days: [d('2023-01-01')] } }, 0);
    expect(asked).toHaveLength(2);
    expect(new URL(asked[1]).searchParams.get('startTime')).toBe(String(Date.parse('2025-09-27T00:00:00Z')));
    expect(store.points(XAU_SERIES)).toHaveLength(1001);
    expect(store.source('binance').asOf).toBe('2025-09-27');
  });

  it('Alpaca: follows the page token through closes and corporate actions', async () => {
    process.env.ALPACA_KEY_ID = 'k';
    process.env.ALPACA_SECRET_KEY = 's';
    const store = openMarket(':memory:');
    const asked: string[] = [];
    const fetchFn = (async (url: string) => {
      asked.push(url);
      if (url.includes('/bars')) {
        return url.includes('page_token=b2')
          ? Response.json({ bars: { SPY: [{ t: '2026-10-29T04:00:00Z', c: 101 }] }, next_page_token: null })
          : Response.json({ bars: { SPY: [{ t: '2026-10-10T04:00:00Z', c: 100 }] }, next_page_token: 'b2' });
      }
      return url.includes('page_token=a2')
        ? Response.json({ corporate_actions: { forward_splits: [{ symbol: 'SPY', ex_date: '2026-10-21', new_rate: 2, old_rate: 1 }] }, next_page_token: null })
        : Response.json({ corporate_actions: { cash_dividends: [{ symbol: 'SPY', ex_date: '2026-10-20', rate: 1.5 }] }, next_page_token: 'a2' });
    }) as unknown as typeof fetch;
    await refresh(alpaca, { store, fetch: fetchFn, need }, 0);
    expect(asked).toHaveLength(4);
    expect(store.points(closesOf('SPY'))).toHaveLength(2);
    expect(store.points(dividendsOf('SPY'))).toEqual([{ day: '2026-10-20', bid: 1.5 }]);
    expect(store.points(splitsOf('SPY'))).toEqual([{ day: '2026-10-21', bid: 2 }]);
    expect(store.source('alpaca')).toMatchObject({ error: null, asOf: '2026-10-29' });
  });
});

describe('crypto', () => {
  const need: Need = { today: d('2026-10-30'), days: [d('2026-10-20')], funds: [], stocks: [], bist: [], crypto: ['BAD', 'AAA'] };
  const kline = (day: string) => [Date.parse(`${day}T00:00:00Z`), '0', '0', '0', '2'];

  it('keeps the other coins when one fails, and still reports the failure', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async (url: string) => (url.includes('BADUSDT') ? new Response('', { status: 400 }) : Response.json([kline('2026-10-29')]))) as unknown as typeof fetch;
    await refresh(crypto, { store, fetch: fetchFn, need }, 0);
    expect(store.points('CRYPTO:AAA')).toHaveLength(1);
    expect(store.source('crypto').error).toContain('400');
  });

  it('dates itself by its newest point, so a delisted coin can\'t make it look behind', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async (url: string) => Response.json([kline(url.includes('BADUSDT') ? '2026-09-02' : '2026-10-29')])) as unknown as typeof fetch;
    await refresh(crypto, { store, fetch: fetchFn, need }, 0);
    expect(store.source('crypto')).toMatchObject({ error: null, asOf: '2026-10-29' });
  });

  it('marks a coin with no history as missed instead of failing the source', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async () => Response.json([])) as unknown as typeof fetch;
    await refresh(crypto, { store, fetch: fetchFn, need }, 0);
    expect(store.source('crypto')).toMatchObject({ error: null, asOf: null });
    expect(crypto.wants!({ store, fetch: fetchFn, need })).toBe(false);
  });

  it('isn\'t behind after one slow pass: a feed fetched every 15 seconds is fine for five minutes', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async () => Response.json([kline('2026-10-30')])) as unknown as typeof fetch;
    await refresh(crypto, { store, fetch: fetchFn, need: { ...need, crypto: ['AAA'] } }, 0);
    const row = store.source('crypto');
    expect(stateOf(crypto, row, 4 * 60_000, need.today).state).toBe('live');
    expect(stateOf(crypto, row, 6 * 60_000, need.today).state).toBe('stale');
  });
  it('once a coin has its history, asks only from its newest day, whose price can still move', async () => {
    const store = openMarket(':memory:');
    const one: Need = { ...need, crypto: ['AAA'] };
    store.putPoints('CRYPTO:AAA', [{ day: d('2026-10-01'), bid: 1 }, { day: d('2026-10-29'), bid: 1 }]);
    const asked: string[] = [];
    const fetchFn = (async (url: string) => {
      asked.push(url);
      return Response.json([kline('2026-10-29'), kline('2026-10-30')]);
    }) as unknown as typeof fetch;
    await refresh(crypto, { store, fetch: fetchFn, need: one }, 0);
    expect(asked).toEqual([expect.stringContaining(`startTime=${Date.parse('2026-10-29T00:00:00Z')}`)]);
    expect(store.points('CRYPTO:AAA').at(-1)).toEqual({ day: '2026-10-30', bid: 2 });
  });
});

describe('an answer of the wrong shape', () => {
  const parsers: [string, () => unknown, RegExp][] = [
    ['TEFAS with no list', () => parseTefas({ message: 'down' }), /TEFAS prices is not a list/],
    ['a TEFAS row that is no object', () => parseTefas({ resultList: [1] }), /TEFAS row is not an object/],
    ['a TEFAS price that is no number', () => parseTefas({ resultList: [{ tarih: '2026-10-29', fiyat: 'yok' }] }), /TEFAS price on 2026-10-29 is not a number/],
    ['Binance with an object', () => parseKlines({ code: -1 }), /Binance klines is not a list/],
    ['a Binance row that is no list', () => parseKlines([{}]), /Binance kline is not a list/],
    ['a Binance close of zero', () => parseKlines([[1, 0, 0, 0, '0']]), /Binance close is not above zero/],
    ['Alpaca bars with null rows', () => parseBars({ bars: { SPY: null } }), /Alpaca bars for SPY is not a list/],
    ['an Alpaca bar with no time', () => parseBars({ bars: { SPY: [{ c: 1 }] } }), /Alpaca bar time for SPY is not text/],
    ['an Alpaca page token that is no text', () => parseBars({ bars: {}, next_page_token: 7 }), /Alpaca page token is not text/],
    ['Alpaca actions that are no object', () => parseActions({ corporate_actions: [] }), /Alpaca corporate actions is not an object/],
    ['an Alpaca split with no rate', () => parseActions({ corporate_actions: { forward_splits: [{ symbol: 'A', ex_date: '2026-01-02' }] } }), /Alpaca split for A on 2026-01-02 is not a number/],
    ['an Alpaca asset list that is no list', () => parseCatalog({ message: 'forbidden' }), /Alpaca asset list is not a list/],
    ['an Alpaca calendar that is no list', () => isTradingDay({ message: 'forbidden' }), /Alpaca calendar is not a list/],
    ['Alpaca snapshots that are a list', () => parseSnapshots([]), /Alpaca snapshots is not an object/],
    ['an Alpaca trade with a bad time', () => parseSnapshots({ A: { latestTrade: { p: 1, t: 'noon' } } }), /Alpaca trade time for A is not a time/],
    ['İş Yatırım with a null row', () => parseBist({ value: [null] }), /İş Yatırım row is not an object/],
    ['BLS with rows that are no list', () => parseUsCpi({ Results: { series: [{ data: 5 }] } }), /BLS rows is not a list/],
  ];

  it.each(parsers)('names the problem: %s', (_, parse, message) => {
    expect(parse).toThrow(message);
  });

  it('reads a null body as a clear error rather than a TypeError', () => {
    for (const parse of [parseTefas, parseBist, parseBars, parseActions, parseSnapshots, parseUsCpi]) {
      expect(() => parse(null)).toThrow(/is not an object/);
    }
  });

  it('an Alpaca calendar that isn\'t a list shows in the source, and doesn\'t read as market closed', async () => {
    process.env.ALPACA_KEY_ID = 'k';
    process.env.ALPACA_SECRET_KEY = 's';
    const store = openMarket(':memory:');
    const asked: string[] = [];
    const fetchFn = (async (url: string) => {
      asked.push(url);
      return Response.json({ message: 'forbidden' });
    }) as unknown as typeof fetch;
    await refresh(quotes, { store, fetch: fetchFn, need: { today: d('2026-10-30'), days: [], funds: [], stocks: ['ABC'], bist: [], crypto: [] } }, 1000);
    expect(store.source('quotes').error).toContain('Alpaca calendar is not a list');
    expect(asked).toHaveLength(1);
  });

  it('a TEFAS answer of the wrong shape shows in the source, and doesn\'t mark the fund missed', async () => {
    const store = openMarket(':memory:');
    const need: Need = { today: d('2026-10-30'), days: [], funds: ['AAA'], stocks: [], bist: [], crypto: [] };
    await refresh(tefas, { store, fetch: (async () => Response.json({ message: 'down' })) as unknown as typeof fetch, need }, 0);
    expect(store.source('tefas').error).toContain('TEFAS prices is not a list');
    expect(store.missed('TEFAS:AAA', need.today)).toBe(false);
  });
});

describe('where a pull starts', () => {
  const need: Need = { today: d('2026-10-29'), days: [d('2026-03-10'), d('2026-01-20')], funds: [], stocks: [], bist: [], crypto: [] };

  it('starts at the oldest day asked for, or today when nothing older is', () => {
    expect(earliest(need)).toBe('2026-01-20');
    expect(earliest({ ...need, days: [] })).toBe('2026-10-29');
  });

  it('reaches ten days further back, so the oldest day has a close before it', () => {
    expect(pullStart(need)).toBe('2026-01-10');
  });

  it('counts a series with no points as starting too late', () => {
    const store = openMarket(':memory:');
    expect(startsAfter(store, 'X', d('2026-01-02'))).toBe(true);
    store.putPoints('X', [{ day: d('2026-01-02'), bid: 1 }]);
    expect(startsAfter(store, 'X', d('2026-01-02'))).toBe(false);
    expect(startsAfter(store, 'X', d('2026-01-01'))).toBe(true);
  });
});

describe('refresh', () => {
  const need: Need = { today: d('2026-10-29'), days: [d('2026-10-29')], funds: ['TTE'], stocks: [], bist: [], crypto: [] };
  const ok = (async () => new Response(fixture('tefas-tte.json'))) as unknown as typeof fetch;
  const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;

  it('keeps the last good prices and their fetch time when a later fetch fails', async () => {
    const store = openMarket(':memory:');
    await refresh(tefas, { store, fetch: ok, need }, 1000);
    await refresh(tefas, { store, fetch: down, need }, 1000 + 2 * tefas.ttl);
    expect(store.points('TEFAS:TTE')).toHaveLength(3);
    const row = store.source('tefas');
    expect(row).toMatchObject({ fetchedAt: 1000, asOf: '2026-10-28', error: expect.stringContaining('503') });
    expect(stateOf(tefas, row, 1000 + 2 * tefas.ttl, need.today)).toMatchObject({ state: 'failed', asOf: '2026-10-28' });
  });

  it('does not refetch within the ttl', async () => {
    const store = openMarket(':memory:');
    let calls = 0;
    const counting = (async () => (calls++, new Response(fixture('tefas-tte.json')))) as unknown as typeof fetch;
    await refresh(tefas, { store, fetch: counting, need }, 0);
    await refresh(tefas, { store, fetch: counting, need }, tefas.ttl / 2);
    expect(calls).toBe(1);
  });

  it('waits a minute after a failure, even for a fund with no price yet', async () => {
    const store = openMarket(':memory:');
    let calls = 0;
    const failing = (async () => (calls++, new Response('', { status: 503 }))) as unknown as typeof fetch;
    for (const at of [0, 15_000, 30_000, 45_000]) {
      await refresh(tefas, { store, fetch: failing, need }, at);
    }
    expect(calls).toBe(1);
    await refresh(tefas, { store, fetch: ok, need }, 60_000);
    expect(store.points('TEFAS:TTE')).toHaveLength(3);
  });

  it('is live after a good fetch, pending when the newest point trails, stale when the fetch is old', async () => {
    const store = openMarket(':memory:');
    await refresh(tefas, { store, fetch: ok, need }, 0);
    const row = store.source('tefas');
    expect(stateOf(tefas, row, 0, d('2026-10-29')).state).toBe('live');
    expect(stateOf(tefas, row, 0, d('2026-10-31')).state).toBe('pending');
    expect(stateOf(tefas, row, 4 * tefas.ttl, d('2026-10-29')).state).toBe('stale');
  });

  it('TCMB fetches only the days asked for, walking back over a 404 weekend once', async () => {
    const store = openMarket(':memory:');
    const xml = fixture('tcmb-today.xml');
    const asked: string[] = [];
    const fetchFn = (async (url: string) => {
      asked.push(url);
      if (url.endsWith('today.xml')) {
        return new Response(xml);
      }
      if (url.endsWith('/24102025.xml')) {
        return new Response(xml.replace('Tarih="27.10.2026"', 'Tarih="24.10.2025"'));
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const weekend: Need = { today: d('2025-10-27'), days: [d('2025-10-26'), d('2025-10-27')], funds: [], stocks: [], bist: [], crypto: [] };
    await refresh(tcmb, { store, fetch: fetchFn, need: weekend }, 0);
    expect(asked.map((u) => u.split('/').at(-1))).toEqual(['today.xml', '26102025.xml', '25102025.xml', '24102025.xml']);
    expect(store.points(FX_SERIES.USD).map((p) => p.day)).toEqual(['2025-10-24', '2026-10-27']);
    expect(tcmb.wants!({ store, fetch: fetchFn, need: weekend })).toBe(false);
  });

  it('TCMB fills in the weekdays between stored rates a batch at a time', async () => {
    const store = openMarket(':memory:');
    const xml = fixture('tcmb-today.xml');
    const asked: string[] = [];
    const answer = (dd: string, mm: string, yyyy: string) => xml.replace('Tarih="27.10.2026"', `Tarih="${dd}.${mm}.${yyyy}"`);
    const fetchFn = (async (url: string) => {
      asked.push(url);
      const m = /(\d\d)(\d\d)(\d{4})\.xml$/.exec(url);
      return new Response(m ? answer(m[1], m[2], m[3]) : xml);
    }) as unknown as typeof fetch;
    const long: Need = { today: d('2026-10-30'), days: [d('2026-01-05')], funds: [], stocks: [], bist: [], crypto: [] };
    await refresh(tcmb, { store, fetch: fetchFn, need: long }, 0);
    expect(asked.length).toBe(51);
    expect(tcmb.wants!({ store, fetch: fetchFn, need: long })).toBe(true);
    for (let i = 1; i < 8; i++) {
      await refresh(tcmb, { store, fetch: fetchFn, need: long }, i);
    }
    expect(tcmb.wants!({ store, fetch: fetchFn, need: long })).toBe(false);
    expect(store.points(FX_SERIES.USD).map((p) => p.day)).toContain('2026-06-15');
  });

  it('TEFAS keeps the other funds when one fails, and still reports the failure', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async (_url: string, init: RequestInit) =>
      String(init.body).includes('BAD') ? new Response('down', { status: 500 }) : new Response(JSON.stringify({ resultList: [{ tarih: '2026-10-29', fiyat: 2 }] }))) as unknown as typeof fetch;
    await refresh(tefas, { store, fetch: fetchFn, need: { today: d('2026-10-30'), days: [], funds: ['BAD', 'AAA'], stocks: [], bist: [], crypto: [] } }, 0);
    expect(store.points('TEFAS:AAA')).toHaveLength(1);
    expect(store.source('tefas').error).toContain('500');
  });

  it('TEFAS dates itself by the market, so a closed fund can\'t make it look behind', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async (_url: string, init: RequestInit) =>
      new Response(JSON.stringify({ resultList: [{ tarih: String(init.body).includes('OLD') ? '2026-09-02' : '2026-10-29', fiyat: 2 }] }))) as unknown as typeof fetch;
    await refresh(tefas, { store, fetch: fetchFn, need: { today: d('2026-10-30'), days: [], funds: ['OLD', 'AAA'], stocks: [], bist: [], crypto: [] } }, 0);
    expect(store.source('tefas').asOf).toBe('2026-10-29');
  });

  it('CPI source reports the level date of its newest month', async () => {
    const store = openMarket(':memory:');
    await refresh(cpi, { store, fetch: (async () => new Response(fixture('tcmb-cpi.html'))) as unknown as typeof fetch, need }, 0);
    expect(store.source('cpi').asOf).toBe('2026-10-01');
  });
});

describe('the scheduler', () => {
  const buy: Txn = { id: 'b', day: d('2025-02-10'), broker: 'manual', kind: 'buy', asset: 'TEFAS:TTE' as AssetId, qty: 10, price: 1, ccy: 'TRY', fee: 0, funding: 'external' };

  it('needs every entry day, every period start, today, and the funds the ledgers hold', () => {
    const need = needOf([[buy]], d('2026-10-29'));
    expect(need.funds).toEqual(['TTE', 'GTL']);
    expect(needOf([[{ ...buy, asset: 'NYSEARCA:SPY' as AssetId }]], d('2026-10-29')).stocks).toEqual(['SPY']);
    expect(needOf([[{ ...buy, asset: 'BIST:THYAO' as AssetId }]], d('2026-10-29')).bist).toEqual(['THYAO']);
    expect(needOf([[{ ...buy, asset: 'CRYPTO:BTC' as AssetId }]], d('2026-10-29')).crypto).toEqual(['BTC']);
    expect(need.days).toEqual(expect.arrayContaining(['2025-02-10', '2025-02-09', '2025-12-31', '2026-09-29', '2026-10-28', '2026-10-29']));
  });

  it('fetches a fund the ledger holds without a request asking for it', async () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    ledger.record(buy);
    const fetchFn = (async (url: string) =>
      url.includes('tefas') ? new Response(fixture('tefas-tte.json')) : new Response('', { status: 503 })) as unknown as typeof fetch;
    await tick(market, [ledger], fetchFn, Date.parse('2026-10-29T12:00:00Z'));
    expect(market.points('TEFAS:TTE')).toHaveLength(3);
    expect(market.source('tcmb').error).toContain('503');
  });
});

describe('a price asked for on a form', () => {
  const day = d('2026-01-05');
  const asking = () => {
    const asked: string[] = [];
    const fetchFn = (async (url: string) => {
      asked.push(url);
      return new Response('', { status: 503 });
    }) as unknown as typeof fetch;
    return { asked, fetchFn };
  };

  it.each([
    ['TEFAS:AAA', 'tefas.gov.tr'],
    ['BIST:AAA', 'hisse=THYAO'],
    ['CRYPTO:AAA', 'symbol=AAAUSDT'],
  ])('%s goes to its own source', async (asset, host) => {
    const { asked, fetchFn } = asking();
    await fetchPrices(openMarket(':memory:'), asset as AssetId, day, fetchFn);
    expect(asked.some((u) => u.includes(host))).toBe(true);
  });

  it('asks about a US stock only once the list knows it', async () => {
    process.env.ALPACA_KEY_ID = 'k';
    process.env.ALPACA_SECRET_KEY = 's';
    const store = openMarket(':memory:');
    const { asked, fetchFn } = asking();
    await fetchPrices(store, 'NASDAQ:ABC' as AssetId, day, fetchFn);
    expect(asked).toEqual([]);
    store.putAsset({ id: 'NASDAQ:ABC' as AssetId, market: 'NASDAQ', symbol: 'ABC', quote: 'USD', unit: 'share', names: { en: 'ABC', tr: 'ABC' }, priceSeries: closesOf('ABC') });
    await fetchPrices(store, 'NASDAQ:ABC' as AssetId, day, fetchFn);
    expect(asked[0]).toContain('symbols=SPY,QQQ,BIL,ABC');
  });

  it('gold asks for the ounce and the rate, and a market with no source asks nothing', async () => {
    const { asked, fetchFn } = asking();
    await fetchPrices(openMarket(':memory:'), 'GOLD:GAUTRY' as AssetId, day, fetchFn);
    expect(asked.some((u) => u.includes('PAXGUSDT'))).toBe(true);
    expect(asked.some((u) => u.includes('tcmb.gov.tr'))).toBe(true);
    const other = asking();
    await fetchPrices(openMarket(':memory:'), 'CASH:USD' as AssetId, day, other.fetchFn);
    expect(other.asked).toEqual([]);
  });
});

describe('fund and BIST prices', () => {
  const days = ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-12'].map(d);
  const seeded = (id: string, bids: number[]) => {
    const store = openMarket(':memory:');
    store.putPoints(id, bids.map((bid, i) => ({ day: days[i], bid })));
    return { store, ledger: openLedger(':memory:') };
  };
  const bumpy = [100, 133, 100, 100, 100, 100];

  it('screens each market at its own limit', () => {
    const fund = seeded('TEFAS:AAA', bumpy);
    expect(fundSeries(fund.store, fund.ledger, 'TEFAS:AAA' as AssetId).points.map((p) => p.bid)).toEqual([100, 100, 100, 100, 100]);
    const stock = seeded('BIST:AAA', bumpy);
    expect(fundSeries(stock.store, stock.ledger, 'BIST:AAA' as AssetId).points.map((p) => p.bid)).toEqual(bumpy);
  });

  it('looks through a BIST bonus issue', () => {
    const { store, ledger } = seeded('BIST:AAA', [100, 50, 50, 50, 50, 50]);
    store.putPoints('BIST:AAA:split', [{ day: days[1], bid: 2 }]);
    expect(fundSeries(store, ledger, 'BIST:AAA' as AssetId).points).toHaveLength(6);
  });

  it('puts a correction on its day, past a price the screen would have dropped', () => {
    const { store, ledger } = seeded('TEFAS:AAA', bumpy);
    ledger.setPref('prices', { 'TEFAS:AAA': { [days[1]]: 101 } });
    const own = fundSeries(store, ledger, 'TEFAS:AAA' as AssetId);
    expect(own.points.map((p) => p.bid)).toEqual([100, 101, 100, 100, 100, 100]);
    expect(priceOn(store, ledger, 'TEFAS:AAA' as AssetId, days[1])).toBe(101);
  });
});

describe('a preference', () => {
  const positive = (raw: unknown) => {
    if (typeof raw !== 'number' || raw <= 0) {
      throw new Error('Not a positive number');
    }
    return raw;
  };

  it('goes through the caller\'s parser, and a missing one is the fallback', () => {
    const ledger = openLedger(':memory:');
    expect(ledger.pref('size', positive, 3)).toBe(3);
    ledger.setPref('size', 5);
    expect(ledger.pref('size', positive, 3)).toBe(5);
  });

  it('falls back when the stored value no longer parses', () => {
    const ledger = openLedger(':memory:');
    ledger.setPref('size', 'big');
    expect(ledger.pref('size', positive, 3)).toBe(3);
  });

  it('treats a stored price correction that is no price as no corrections', () => {
    const ledger = openLedger(':memory:');
    expect(priceEditsOf(ledger)).toEqual({});
    ledger.setPref('prices', { 'TEFAS:AAA': { '2026-01-05': 0 } });
    expect(priceEditsOf(ledger)).toEqual({});
  });
});

describe('the pass loop', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const counted = () => {
    const ends: (() => void)[] = [];
    const pass = vi.fn(() => new Promise<void>((end) => ends.push(end)));
    return { pass, ends };
  };

  it('is cold until the first pass ends, and starts the next 15 seconds later', async () => {
    vi.useFakeTimers();
    const { pass, ends } = counted();
    const passes = scheduler(pass);
    void passes.now();
    expect(passes.warm()).toBe(false);
    ends[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(passes.warm()).toBe(true);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(pass).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(pass).toHaveBeenCalledTimes(2);
  });

  it('never overlaps: writes during a pass become one more pass, straight after', async () => {
    vi.useFakeTimers();
    const { pass, ends } = counted();
    const passes = scheduler(pass);
    void passes.now();
    void passes.now();
    void passes.now();
    expect(pass).toHaveBeenCalledTimes(1);
    ends[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(pass).toHaveBeenCalledTimes(2);
    ends[1]();
    await vi.advanceTimersByTimeAsync(0);
    expect(pass).toHaveBeenCalledTimes(2);
  });

  it('goes on after a pass that throws', async () => {
    vi.useFakeTimers();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pass = vi.fn(async () => {
      throw new Error('bad pass');
    });
    const passes = scheduler(pass);
    void passes.now();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(pass).toHaveBeenCalledTimes(2);
    expect(passes.warm()).toBe(true);
    expect(logged).toHaveBeenCalled();
  });
});

describe('asset search', () => {
  it('folds Turkish letters both ways and ranks an exact ticker first', () => {
    const market = openMarket(':memory:');
    const fund = (symbol: string, tr: string): Asset => ({ id: `TEFAS:${symbol}` as AssetId, market: 'TEFAS', symbol, quote: 'TRY', unit: 'share', names: { en: tr, tr }, priceSeries: `TEFAS:${symbol}` });
    market.putAssets([fund('TTE', 'İş Portföy Teknoloji'), fund('AFT', 'Türk Hava Yolları Fonu'), fund('TT', 'Başka')]);
    expect(searchAssets(market, 'yollari').map((a) => a.symbol)).toEqual(['AFT']);
    expect(searchAssets(market, 'is port').map((a) => a.symbol)).toEqual(['TTE']);
    expect(searchAssets(market, 'tt').map((a) => a.symbol)).toEqual(['TT', 'TTE']);
    expect(searchAssets(market, 'gram')[0].id).toBe('GOLD:GAUTRY');
    expect(searchAssets(market, 'ons')[0].id).toBe('GOLD:XAUUSD');
    market.putAssets([{ ...fund('GOLD', 'Bir şirket'), id: 'NYSE:GOLD' as AssetId, market: 'NYSE', quote: 'USD' }]);
    expect(searchAssets(market, 'gold').slice(0, 2).map((a) => a.id)).toEqual(['GOLD:XAUUSD', 'NYSE:GOLD']);
    expect(searchAssets(market, 'xauusd')[0].id).toBe('GOLD:XAUUSD');
    expect(searchAssets(market, 'xau')[0].id).toBe('GOLD:XAUUSD');
  });
});

describe('the US stock list', () => {
  it('keeps listed stocks, names their exchange in our ids, and drops the rest', () => {
    const list = parseCatalog([
      { symbol: 'SPY', name: 'SPY fund', exchange: 'ARCA', class: 'us_equity' },
      { symbol: 'ZZZ', name: 'Off market', exchange: 'OTC', class: 'us_equity' },
    ]);
    expect(list.map((a) => a.id)).toEqual(['NYSEARCA:SPY']);
  });
});

describe('US CPI', () => {
  const row = (year: string, period: string, value: string) => ({ year, period, value });

  it('puts each month on the 1st of the next, oldest first, and skips the month BLS never collected', () => {
    const body = { Results: { series: [{ data: [row('2025', 'M11', '325.0'), row('2025', 'M10', '-'), row('2025', 'M09', '324.8'), row('2025', 'M13', '320.0')] }] } };
    expect(parseUsCpi(body)).toEqual([
      { day: '2025-10-01', bid: 324.8 },
      { day: '2025-12-01', bid: 325 },
    ]);
  });

  it('refuses an answer with no rows', () => {
    expect(() => parseUsCpi({ status: 'REQUEST_NOT_PROCESSED' })).toThrow('no CPI rows');
  });
});

describe('a fund added by its code', () => {
  it('takes its name from TEFAS', async () => {
    const store = openMarket(':memory:');
    const id = 'TEFAS:TTE' as Asset['id'];
    store.putAsset({ id, market: 'TEFAS', symbol: 'TTE', quote: 'TRY', unit: 'share', names: { en: 'TTE', tr: 'TTE' }, priceSeries: id });
    const ok = (async () => new Response(fixture('tefas-tte.json'))) as unknown as typeof fetch;
    await refresh(tefas, { store, fetch: ok, need: { today: '2026-10-31' as Day, days: [], funds: ['TTE'], stocks: [], bist: [], crypto: [] } }, 1000);
    expect(store.asset(id)?.names.tr).toMatch(/^İŞ PORTFÖY BIST TEKNOLOJİ/);
  });
});

describe('a source that goes wrong', () => {
  const need: Need = { today: d('2026-10-31'), days: [], funds: ['BAD', 'AAA'], stocks: [], bist: [], crypto: [] };

  it('one bad row rolls back, so later writes and backups still work', () => {
    const store = openMarket(':memory:');
    expect(() => store.putPoints('X', [{ day: d('2026-01-01'), bid: 1 }, { day: d('2026-01-02'), bid: NaN }])).toThrow();
    expect(store.points('X')).toEqual([]);
    store.putPoints('X', [{ day: d('2026-01-01'), bid: 1 }]);
    expect(store.points('X')).toHaveLength(1);
  });

  it('a fund code TEFAS doesn\'t know leaves the other funds updating, and isn\'t asked for every minute', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async (_url: string, init: RequestInit) =>
      new Response(String(init.body).includes('BAD') ? '{"resultList":[]}' : fixture('tefas-tte.json'))) as unknown as typeof fetch;
    await refresh(tefas, { store, fetch: fetchFn, need }, 1000);
    expect(store.source('tefas').error).toBeNull();
    expect(store.points('TEFAS:AAA').length).toBeGreaterThan(0);
    expect(tefas.wants?.({ store, fetch: fetchFn, need: { ...need, funds: ['BAD'] } })).toBe(false);
  });

  it('a shorter TÜFE table keeps the stored levels', async () => {
    const store = openMarket(':memory:');
    store.putPoints(CPI_SERIES, [{ day: d('2026-09-01'), bid: 500 }]);
    const fetchFn = (async () => new Response(fixture('tcmb-cpi.html'))) as unknown as typeof fetch;
    await refresh(cpi, { store, fetch: fetchFn, need }, 1000);
    expect(store.points(CPI_SERIES).find((p) => p.day === '2026-09-01')?.bid).toBeCloseTo(500, 6);
    expect(store.points(CPI_SERIES).at(-1)!.bid).not.toBeCloseTo(100, 0);
  });

  it('a TÜFE cell that isn\'t a number is refused', () => {
    expect(() => parseCpi(fixture('tcmb-cpi.html').replace(/1\.84/, '.'))).toThrow();
  });

  it('a working source that has fallen far behind reads as stale, not pending', () => {
    const row = { id: 'tefas', fetchedAt: 1000, asOf: d('2026-09-02'), attemptedAt: 1000, error: null };
    expect(stateOf(tefas, row, 2000, d('2026-10-31')).state).toBe('stale');
    expect(stateOf(tefas, { ...row, asOf: d('2026-10-29') }, 2000, d('2026-10-31')).state).toBe('pending');
  });
});

describe('a weekday TCMB has no bulletin for', () => {
  const need: Need = { today: d('2026-10-30'), days: [d('2026-10-28')], funds: [], stocks: [], bist: [], crypto: [] };
  const today = '<Tarih_Date Tarih="30.10.2026" Date="10/30/2026"><Currency Kod="USD" CurrencyCode="USD"><ForexBuying>45</ForexBuying><ForexSelling>45.1</ForexSelling></Currency><Currency Kod="EUR" CurrencyCode="EUR"><ForexBuying>50</ForexBuying><ForexSelling>50.1</ForexSelling></Currency></Tarih_Date>';

  it('is asked again on the next pull, in case the archive was only late', async () => {
    const store = openMarket(':memory:');
    let asked = 0;
    const fetchFn = (async (url: string) => {
      if (url.includes('today.xml')) {
        return new Response(today);
      }
      asked += url.includes('202610/28102026') ? 1 : 0;
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    await refresh(tcmb, { store, fetch: fetchFn, need }, 1000);
    expect(tcmb.wants?.({ store, fetch: fetchFn, need })).toBe(false);
    await refresh(tcmb, { store, fetch: fetchFn, need }, 1000 + tcmb.ttl);
    expect(asked).toBe(2);
  });
});

describe('a day TCMB keeps failing on', () => {
  const need: Need = { today: d('2026-10-30'), days: [d('2026-10-28')], funds: [], stocks: [], bist: [], crypto: [] };
  const bulletin = (dd: string) => `<Tarih_Date Tarih="${dd}.10.2026"><Currency Kod="USD"><ForexBuying>45</ForexBuying><ForexSelling>45.1</ForexSelling></Currency><Currency Kod="EUR"><ForexBuying>50</ForexBuying><ForexSelling>50.1</ForexSelling></Currency></Tarih_Date>`;
  const minute = 60_000;
  const failingOn = (fail: () => Promise<Response>) => {
    const asked = { failing: 0 };
    const fetchFn = (async (url: string) => {
      if (url.endsWith('/28102026.xml')) {
        asked.failing++;
        return fail();
      }
      return new Response(bulletin(/(\d\d)102026\.xml$/.exec(url)?.[1] ?? '30'));
    }) as unknown as typeof fetch;
    return { asked, fetchFn };
  };
  const pulls = async (store: ReturnType<typeof openMarket>, fetchFn: typeof fetch, count: number, from = 0) => {
    for (let i = from; i < from + count; i++) {
      await refresh(tcmb, { store, fetch: fetchFn, need }, i * minute);
    }
  };

  it('stops after three tries, and the rate before it answers for that day', async () => {
    const store = openMarket(':memory:');
    const { asked, fetchFn } = failingOn(async () => new Response('', { status: 500 }));
    await pulls(store, fetchFn, 2);
    expect(tcmb.wants!({ store, fetch: fetchFn, need })).toBe(true);
    await pulls(store, fetchFn, 1, 2);
    expect(asked.failing).toBe(3);
    expect(tcmb.wants!({ store, fetch: fetchFn, need })).toBe(false);
    expect(store.points(FX_SERIES.USD).map((p) => p.day)).toEqual(['2026-10-27', '2026-10-29', '2026-10-30']);
    await refresh(tcmb, { store, fetch: fetchFn, need }, 3 * minute + tcmb.ttl);
    expect(asked.failing).toBe(3);
    expect(store.source('tcmb').error).toBeNull();
  });

  it('counts a request that never answers, and a bulletin that can\'t be read', async () => {
    for (const fail of [() => Promise.reject(new Error('timed out')), async () => new Response('<html>busy</html>')]) {
      const store = openMarket(':memory:');
      const { asked, fetchFn } = failingOn(fail);
      await pulls(store, fetchFn, 5);
      expect(asked.failing).toBe(3);
    }
  });

  it('gives up for this run only: the day isn\'t recorded as having no bulletin', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'outpace-tcmb-'));
    try {
      const path = join(dir, 'market.db');
      const store = openMarket(path);
      const { asked, fetchFn } = failingOn(async () => new Response('', { status: 500 }));
      await pulls(store, fetchFn, 3);
      expect(store.missed(FX_SERIES.USD, d('2026-10-28'))).toBe(false);
      await pulls(openMarket(path), fetchFn, 1, 3);
      expect(asked.failing).toBe(4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('benchmarks that need a source of their own', () => {
  it('reads the BIST 100 close from any stock\'s row', () => {
    const body = { value: [{ HGDG_TARIH: '03-06-2024', HG_KAPANIS: 10, HGDG_KAPANIS: 10, END_DEGER: 9500 }] };
    expect(parseBist(body).index).toEqual([{ day: '2024-06-03', bid: 9500 }]);
  });

  it('fetches the money market fund even when nobody holds it', () => {
    expect(needOf([[]], d('2026-10-31')).funds).toEqual(['GTL']);
  });
});

describe('BIST 100 and the stocks around it', () => {
  const rows = (close: number) => ({ value: [{ HGDG_TARIH: '29-10-2026', HG_KAPANIS: close, HGDG_KAPANIS: close, END_DEGER: 10_000 }] });
  const need: Need = { today: d('2026-10-30'), days: [d('2026-10-29')], funds: [], stocks: [], bist: ['ASELS'], crypto: [] };

  it('stores a held stock and the index when THYAO fails, and still reports the failure', async () => {
    const store = openMarket(':memory:');
    const fetchFn = (async (url: string) => (url.includes('THYAO') ? new Response('', { status: 500 }) : Response.json(rows(170)))) as unknown as typeof fetch;
    await refresh(bist, { store, fetch: fetchFn, need }, 1000);
    expect(store.points('BIST:ASELS')).toHaveLength(1);
    expect(store.points('BIST:XU100')).toHaveLength(1);
    expect(store.source('bist').error).not.toBeNull();
  });
});

describe('a quotes pass that priced nothing', () => {
  it('doesn\'t read as today\'s prices', async () => {
    const store = openMarket(':memory:');
    process.env.ALPACA_KEY_ID = 'k';
    process.env.ALPACA_SECRET_KEY = 's';
    const fetchFn = (async (url: string) => Response.json(url.includes('calendar') ? [] : {})) as unknown as typeof fetch;
    await refresh(quotes, { store, fetch: fetchFn, need: { today: d('2026-10-30'), days: [], funds: [], stocks: ['ABC'], bist: [], crypto: [] } }, 1000);
    expect(store.source('quotes').asOf).toBeNull();
  });
});
