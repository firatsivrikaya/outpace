import { describe, expect, it } from 'vitest';
import { allocationOf, DEFAULT_LIMITS, risksOf } from './risks.ts';
import type { Ccy, ClassId, Unit } from '../shared/view.ts';

const row = (ticker: string, cls: ClassId, TRY: number, quote: Ccy = 'TRY', unit: Unit = 'share') => ({ id: ticker, ticker, cls, quote, unit, value: { TRY } });

describe('risk warnings', () => {
  it('names one holding above the limit', () => {
    const risks = risksOf([row('AAA', 'us', 30, 'USD'), row('BBB', 'fund', 35), row('CCC', 'fund', 35)], 'TRY', { ...DEFAULT_LIMITS, cls: 1, currency: 1, holding: 0.34 });
    expect(risks.map((r) => r.what)).toEqual(['BBB', 'CCC']);
    expect(risks[0]).toMatchObject({ kind: 'holding', share: 0.35, limit: 0.34 });
  });

  it('adds dollar cash, US stocks and crypto into dollars, but leaves gold out', () => {
    const risks = risksOf([row('USDTRY', 'fx', 40, 'USD', 'cash'), row('AAA', 'us', 25, 'USD'), row('BTC', 'crypto', 5, 'USD'), row('GAU', 'gold', 30)], 'TRY', DEFAULT_LIMITS);
    expect(risks.find((r) => r.kind === 'currency')).toMatchObject({ what: 'USD' });
    expect(risks.find((r) => r.kind === 'currency')?.share).toBeCloseTo(0.7, 9);
  });

  it('doesn\'t treat cash as a single position', () => {
    const risks = risksOf([row('TRY', 'fx', 90, 'TRY', 'cash'), row('AAA', 'fund', 10)], 'TRY', { holding: 0.5, cls: 1, currency: 1 });
    expect(risks).toEqual([]);
  });

  it('says nothing about a balanced portfolio or an empty one', () => {
    expect(risksOf([row('A', 'fund', 20), row('B', 'bist', 20), row('C', 'us', 20, 'USD'), row('D', 'gold', 20), row('E', 'crypto', 20, 'USD')], 'TRY', DEFAULT_LIMITS)).toEqual([]);
    expect(risksOf([], 'TRY', DEFAULT_LIMITS)).toEqual([]);
  });

  it('counts a dollar deposit as dollars', () => {
    const risks = risksOf([row('TRY', 'fx', 10, 'TRY', 'cash'), row('32D', 'deposit', 90, 'USD', 'cash')], 'TRY', DEFAULT_LIMITS);
    expect(risks.find((r) => r.kind === 'currency')).toMatchObject({ what: 'USD' });
  });

  it('warns about an all-cash portfolio only as a currency', () => {
    expect(risksOf([row('TRY', 'fx', 100, 'TRY', 'cash')], 'TRY', DEFAULT_LIMITS).map((r) => r.kind)).toEqual(['currency']);
  });
});

describe('deposits of the same length', () => {
  it('counts each one on its own', () => {
    const deposits = [row('TRY', 'fx', 60), { ...row('32D', 'deposit', 20), id: 'DEPOSIT:a' }, { ...row('32D', 'deposit', 20), id: 'DEPOSIT:b' }];
    expect(risksOf(deposits, 'TRY', DEFAULT_LIMITS).filter((r) => r.kind === 'holding')).toEqual([]);
  });
});

describe('target allocation', () => {
  const held = [
    { cls: 'bist' as const, value: { TRY: 700, USD: 14 } },
    { cls: 'gold' as const, value: { TRY: 300, USD: 6 } },
  ];

  it('says what to buy and sell, in each currency, the furthest from target first', () => {
    const rows = allocationOf(held, { bist: 0.4, gold: 0.35, fund: 0.25 }, 'TRY', ['TRY', 'USD']);
    expect(rows.map((r) => r.cls)).toEqual(['bist', 'fund', 'gold']);
    expect(rows[0]).toMatchObject({ share: 0.7, target: 0.4 });
    expect(rows[0].toBuy.TRY).toBeCloseTo(-300, 9);
    expect(rows[0].toBuy.USD).toBeCloseTo(-6, 9);
    expect(rows[1]).toMatchObject({ share: 0, target: 0.25, toBuy: { TRY: 250, USD: 5 } });
    expect(rows[2].toBuy.TRY).toBeCloseTo(50, 9);
  });

  it('reads a held class with no target as a target of nothing', () => {
    expect(allocationOf(held, { bist: 1 }, 'TRY', ['TRY']).find((r) => r.cls === 'gold')).toMatchObject({ target: 0, toBuy: { TRY: -300 } });
  });

  it('leaves negative cash out of the shares', () => {
    const rows = allocationOf([...held, { cls: 'fx' as const, value: { TRY: -100, USD: -2 } }], {}, 'TRY', ['TRY']);
    expect(rows.map((r) => r.cls)).not.toContain('fx');
    expect(rows.find((r) => r.cls === 'bist')!.share).toBeCloseTo(0.7, 9);
  });
});
