import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { needOf, tick } from './app.ts';
import { openLedger, openMarket } from './db.ts';
import type { AssetId, Day, Txn } from './domain.ts';
import { cpi, parseCpi } from './feeds/cpi.ts';
import { refresh, stateOf, type Need } from './feeds/feed.ts';
import { gramSeries, parseKlines, parseTruncgil } from './feeds/gold.ts';
import { FX_SERIES, parseTcmb, tcmb } from './feeds/tcmb.ts';
import { parseTefas, tefas } from './feeds/tefas.ts';
import { at, series } from './series.ts';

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
    expect(parseTruncgil(JSON.parse(fixture('truncgil-today.json')))).toEqual({ day: '2026-10-29', bid: 6515.77, ask: 6516.58 });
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
  it('is the ounce × USD/TRY bid / 31.1035, with the live quote on its own day', () => {
    const usdtry = series('step', [{ day: d('2025-10-28'), bid: 42, ask: 42.1 }]);
    const xau = [{ day: d('2025-10-28'), bid: 3968.36 }, { day: d('2025-10-29'), bid: 3956.23 }];
    const gram = gramSeries(xau, usdtry, [{ day: d('2025-10-29'), bid: 5400, ask: 5410 }]);
    expect(at(gram, d('2025-10-28')).bid).toBeCloseTo((3968.36 * 42) / 31.1035, 9);
    expect(at(gram, d('2025-10-30'))).toEqual({ bid: 5400, ask: 5410, estimated: false });
  });
});

describe('refresh', () => {
  const need: Need = { today: d('2026-10-29'), days: [d('2026-10-29')], funds: ['TTE'] };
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
    const weekend: Need = { today: d('2026-10-29'), days: [d('2025-10-26'), d('2026-10-29')], funds: [] };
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
