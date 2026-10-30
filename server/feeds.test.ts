import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { needOf, searchAssets, tick } from './app.ts';
import { openLedger, openMarket } from './db.ts';
import type { Asset, AssetId, Day, Txn } from './domain.ts';
import { parseBist } from './feeds/bist.ts';
import { parseBars, parseCatalog, parseDividends, parseSplits } from './feeds/alpaca.ts';
import { cpi, parseCpi } from './feeds/cpi.ts';
import { refresh, stateOf, type Need } from './feeds/feed.ts';
import { dealerSeries, gramSeries, parseKlines, parseTruncgil, readTruncated } from './feeds/gold.ts';
import { FX_SERIES, parseTcmb, tcmb } from './feeds/tcmb.ts';
import { parseTefas, tefas } from './feeds/tefas.ts';
import { at, series, totalReturn } from './series.ts';

const fixture = (name: string) => readFileSync(new URL(`./feeds/fixtures/${name}`, import.meta.url), 'utf8');
const d = (s: string) => s as Day;

describe('feed parsers on saved responses', () => {
  it('TEFAS: one price a day for TTE', () => {
    expect(parseTefas(JSON.parse(fixture('tefas-tte.json')))).toEqual([
      { day: '2026-10-26', bid: 0.996185 },
      { day: '2026-10-27', bid: 0.99785 },
      { day: '2026-10-28', bid: 0.988548 },
    ]);
    expect(() => parseTefas({ resultList: null })).toThrow();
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
    expect(parseKlines(JSON.parse(fixture('binance-paxg.json')))).toEqual([
      { day: '2025-10-28', bid: 3968.36 },
      { day: '2025-10-29', bid: 3956.23 },
      { day: '2025-10-30', bid: 4034.25 },
    ]);
  });

  it('Truncgil: gram gold Buying as the bid and Selling as the ask', () => {
    expect(parseTruncgil(JSON.parse(fixture('truncgil-today.json')))['GOLD:GAUTRY']).toEqual({ day: '2026-10-29', bid: 6515.77, ask: 6516.58 });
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

describe('gram gold', () => {
  it('is the ounce × USD/TRY bid / 31.1035 before any live quote', () => {
    const usdtry = series('step', [{ day: d('2025-10-28'), bid: 42, ask: 42.1 }]);
    const gram = gramSeries([{ day: d('2025-10-28'), bid: 3968.36 }], usdtry, []);
    expect(at(gram, d('2025-10-28')).bid).toBeCloseTo((3968.36 * 42) / 31.1035, 9);
  });

  it('scales the estimate to meet the first live quote, so the switch is not a return', () => {
    // The estimate is ₺5,000 then ₺5,100; the first live quote on the second day is ₺5,355, 5% above it.
    const usdtry = series('step', [{ day: d('2025-10-27'), bid: 1, ask: 1 }]);
    const xau = [{ day: d('2025-10-27'), bid: 5000 * 31.1035 }, { day: d('2025-10-28'), bid: 5100 * 31.1035 }];
    const gram = gramSeries(xau, usdtry, [{ day: d('2025-10-28'), bid: 5355, ask: 5360 }]);
    expect(at(gram, d('2025-10-27')).bid).toBeCloseTo(5250, 9);
    expect(at(gram, d('2025-10-28'))).toEqual({ bid: 5355, ask: 5360, estimated: false });
    expect(at(gram, d('2025-10-28')).bid / at(gram, d('2025-10-27')).bid - 1).toBeCloseTo(5100 / 5000 - 1, 12);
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

  it('refuses a missing list or a bad price', () => {
    expect(() => parseBist({ value: null })).toThrow();
    expect(() => parseBist({ value: [row('03-06-2024', 0, 0)] })).toThrow();
  });
});

describe('gold coins', () => {
  const body = {
    Update_Date: '2026-10-30 13:46:02',
    GRA: { Buying: 6390, Selling: 6391 },
    CEYREKALTIN: { Buying: 10169, Selling: 10404 },
    YIA: { Buying: 5796, Selling: 5803 },
    TAMALTIN: { Buying: 0, Selling: 0 },
  };

  it('reads each dealer quote and leaves out one with no price', () => {
    const quotes = parseTruncgil(body);
    expect(quotes['GOLD:CEYREK']).toEqual({ day: '2026-10-30', bid: 10169, ask: 10404 });
    expect(quotes['GOLD:BILEZIK22']).toEqual({ day: '2026-10-30', bid: 5796, ask: 5803 });
    expect(quotes['GOLD:TAM']).toBeUndefined();
  });

  it('reads the complete records of a response cut off mid-record', () => {
    const cut = JSON.stringify({ ...body, PAL: { Buying: 1571, Selling: 1577 } }).slice(0, -12);
    expect(() => JSON.parse(cut)).toThrow();
    expect(parseTruncgil(readTruncated(cut))['GOLD:CEYREK']).toMatchObject({ bid: 10169 });
    expect(() => readTruncated('<html>down</html>')).toThrow();
  });

  it('gives a coin no price before its first quote, while gram gold keeps its estimate', () => {
    const usdtry = series('step', [{ day: d('2025-10-27'), bid: 40, ask: 40 }]);
    const xau = [{ day: d('2025-10-27'), bid: 3000 }];
    expect(dealerSeries('GOLD:CEYREK', xau, usdtry, []).points).toEqual([]);
    expect(dealerSeries('GOLD:GAUTRY', xau, usdtry, []).points).toHaveLength(1);
  });

  it('refuses a response with no gram gold', () => {
    expect(() => parseTruncgil({ Update_Date: '2026-10-30 13:46:02' })).toThrow();
  });

  it('a coin’s history moves with gram gold at the dealer’s level: ₺5,000 → ₺5,100 grams, first quote ₺8,500', () => {
    const usdtry = series('step', [{ day: d('2025-10-27'), bid: 1, ask: 1 }]);
    const xau = [{ day: d('2025-10-27'), bid: 5000 * 31.1035 }, { day: d('2025-10-28'), bid: 5100 * 31.1035 }];
    const coin = gramSeries(xau, usdtry, [{ day: d('2025-10-28'), bid: 8500, ask: 8700 }]);
    expect(at(coin, d('2025-10-27')).bid).toBeCloseTo((8500 * 5000) / 5100, 9);
    expect(at(coin, d('2025-10-28'))).toEqual({ bid: 8500, ask: 8700, estimated: false });
  });
});

describe('benchmarks', () => {
  it('Alpaca: raw closes per symbol and dividends by ex-date', () => {
    const bars = { bars: { SPY: [{ t: '2026-10-28T04:00:00Z', c: 765.1 }, { t: '2026-10-29T04:00:00Z', c: 768.27 }] } };
    expect(parseBars(bars)).toEqual({ SPY: [{ day: '2026-10-28', bid: 765.1 }, { day: '2026-10-29', bid: 768.27 }] });
    const actions = { corporate_actions: { cash_dividends: [{ symbol: 'QQQ', ex_date: '2026-09-22', rate: 0.68 }] } };
    expect(parseDividends(actions)).toEqual({ QQQ: [{ day: '2026-09-22', bid: 0.68 }] });
    expect(() => parseBars({ message: 'forbidden' })).toThrow();
  });

  it('Alpaca: a 10-for-1 split is a ratio of 10 on its ex-date, and total return looks through it', () => {
    const actions = { corporate_actions: { forward_splits: [{ symbol: 'ABC', ex_date: '2026-01-02', new_rate: 10, old_rate: 1 }] } };
    expect(parseSplits(actions)).toEqual({ ABC: [{ day: '2026-01-02', bid: 10 }] });
    const tr = totalReturn([{ day: d('2026-01-01'), bid: 1000 }, { day: d('2026-01-02'), bid: 101 }], [], [{ day: d('2026-01-02'), bid: 10 }]);
    expect(at(tr, d('2026-01-02')).bid).toBeCloseTo(1.01, 12);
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

describe('refresh', () => {
  const need: Need = { today: d('2026-10-29'), days: [d('2026-10-29')], funds: ['TTE'], stocks: [], bist: [] };
  const ok = (async () => new Response(fixture('tefas-tte.json'))) as unknown as typeof fetch;
  const down = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;

  it('keeps the last good prices and their fetch time when a later fetch fails', async () => {
    const store = openMarket(':memory:');
    await refresh(tefas, { store, fetch: ok, need }, 1000);
    await refresh(tefas, { store, fetch: down, need }, 1000 + 2 * tefas.ttl);
    expect(store.points('TEFAS:TTE')).toHaveLength(3);
    const row = store.source('tefas');
    expect(row).toMatchObject({ fetchedAt: 1000, asOf: '2026-10-28', error: expect.stringContaining('503') });
    expect(stateOf(tefas, row, 1000 + 2 * tefas.ttl, need.today)).toMatchObject({ state: 'failed', age: 120, asOf: '2026-10-28' });
  });

  it('does not refetch within the ttl', async () => {
    const store = openMarket(':memory:');
    let calls = 0;
    const counting = (async () => (calls++, new Response(fixture('tefas-tte.json')))) as unknown as typeof fetch;
    await refresh(tefas, { store, fetch: counting, need }, 0);
    await refresh(tefas, { store, fetch: counting, need }, tefas.ttl / 2);
    expect(calls).toBe(1);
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
    const weekend: Need = { today: d('2026-10-29'), days: [d('2025-10-26'), d('2026-10-29')], funds: [], stocks: [], bist: [] };
    await refresh(tcmb, { store, fetch: fetchFn, need: weekend }, 0);
    expect(asked.map((u) => u.split('/').at(-1))).toEqual(['today.xml', '26102025.xml', '25102025.xml', '24102025.xml']);
    expect(store.points(FX_SERIES.USD).map((p) => p.day)).toEqual(['2025-10-24', '2026-10-27']);
    expect(tcmb.wants!({ store, fetch: fetchFn, need: weekend })).toBe(false);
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
    expect(need.funds).toEqual(['TTE']);
    expect(needOf([[{ ...buy, asset: 'NYSEARCA:SPY' as AssetId }]], d('2026-10-29')).stocks).toEqual(['SPY']);
    expect(needOf([[{ ...buy, asset: 'BIST:THYAO' as AssetId }]], d('2026-10-29')).bist).toEqual(['THYAO']);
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

describe('asset search', () => {
  it('folds Turkish letters both ways and ranks an exact ticker first', () => {
    const market = openMarket(':memory:');
    const fund = (symbol: string, tr: string): Asset => ({ id: `TEFAS:${symbol}` as AssetId, market: 'TEFAS', symbol, quote: 'TRY', unit: 'share', names: { en: tr, tr }, priceSeries: `TEFAS:${symbol}` });
    market.putAssets([fund('TTE', 'İş Portföy Teknoloji'), fund('AFT', 'Türk Hava Yolları Fonu'), fund('TT', 'Başka')]);
    expect(searchAssets(market, 'yollari').map((a) => a.symbol)).toEqual(['AFT']);
    expect(searchAssets(market, 'is port').map((a) => a.symbol)).toEqual(['TTE']);
    expect(searchAssets(market, 'tt').map((a) => a.symbol)).toEqual(['TT', 'TTE']);
    expect(searchAssets(market, 'gram')[0].id).toBe('GOLD:GAUTRY');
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
