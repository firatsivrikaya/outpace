import { describe, expect, it } from 'vitest';
import type { Day } from './domain.ts';
import { converter } from './money.ts';
import { at, screened, series } from './series.ts';

const d = (s: string) => s as Day;

describe('step series', () => {
  const s = series('step', [{ day: d('2026-10-27'), bid: 49.7, ask: 49.79 }, { day: d('2026-10-23'), bid: 49.5 }]);

  it('carries the last point forward over a weekend or holiday', () => {
    expect(at(s, d('2026-10-29'))).toEqual({ bid: 49.7, ask: 49.79, estimated: false });
    expect(at(s, d('2026-10-25'))).toEqual({ bid: 49.5, ask: 49.5, estimated: false });
  });

  it('has no value before its first point', () => {
    expect(() => at(s, d('2026-10-22'))).toThrow();
  });
});

describe('CPI series', () => {
  // August → September +2%, September → October +1%: each point is the level on the 1st.
  const cpi = series('cpi', [
    { day: d('2026-08-01'), bid: 100 },
    { day: d('2026-09-01'), bid: 102 },
    { day: d('2026-10-01'), bid: 103.02 },
  ]);

  it('is exact on a published month', () => {
    expect(at(cpi, d('2026-09-01'))).toEqual({ bid: 102, ask: 102, estimated: false });
  });

  it('interpolates geometrically: 16 September is 15 of 30 days in, 102 × 1.01^(15/30)', () => {
    expect(at(cpi, d('2026-09-16')).bid).toBeCloseTo(102 * 1.01 ** 0.5, 10);
    expect(at(cpi, d('2026-09-16')).estimated).toBe(false);
  });

  it('extends at the last monthly rate past the last month and says it is estimated', () => {
    expect(at(cpi, d('2026-10-16'))).toEqual({ bid: expect.closeTo(103.02 * 1.01 ** (15 / 31), 10), ask: expect.anything(), estimated: true });
    expect(at(cpi, d('2026-11-01')).bid).toBeCloseTo(103.02 * 1.01, 10);
    expect(at(cpi, d('2026-12-01')).bid).toBeCloseTo(103.02 * 1.01 ** 2, 10);
  });

  it('has no value before its first month', () => {
    expect(() => at(cpi, d('2026-07-31'))).toThrow();
  });
});

describe('convert', () => {
  const fx = {
    USD: series('step', [{ day: d('2026-01-02'), bid: 40, ask: 41 }, { day: d('2026-10-27'), bid: 49.7, ask: 49.79 }]),
    EUR: series('step', [{ day: d('2026-01-02'), bid: 47, ask: 48 }, { day: d('2026-10-27'), bid: 57.61, ask: 57.73 }]),
  };
  const convert = converter(fx, 'TRY');
  const today = d('2026-10-29');

  it('sells dollars for lira at the bid: $100 × 49.70 = ₺4,970', () => {
    expect(convert(100, 'USD', 'TRY', today)).toBeCloseTo(4970, 9);
  });

  it('buys dollars with lira at the ask: ₺4,979 / 49.79 = $100', () => {
    expect(convert(4979, 'TRY', 'USD', today)).toBeCloseTo(100, 9);
  });

  it('crosses euros to dollars through lira: €100 × 57.61 / 49.79', () => {
    expect(convert(100, 'EUR', 'USD', today)).toBeCloseTo(5761 / 49.79, 9);
  });

  it('uses the rate of the day asked: $100 on 2 January is ₺4,000', () => {
    expect(convert(100, 'USD', 'TRY', d('2026-01-02'))).toBe(4000);
    expect(convert(123, 'TRY', 'TRY', today)).toBe(123);
  });
});

describe('a price that jumps too far', () => {
  const d = (n: number) => `2026-01-${String(n).padStart(2, '0')}` as Day;
  const steps = (...bids: number[]) => series('step', bids.map((bid, i) => ({ day: d(i + 1), bid })));

  it('drops a one-day typo, and later prices carry on', () => {
    expect(screened(steps(5, 5.1, 0.51, 5.2, 5.3, 5.2), 0.3).points.map((p) => p.bid)).toEqual([5, 5.1, 5.2, 5.3, 5.2]);
  });

  it('holds back the newest price while nothing confirms it', () => {
    const s = screened(steps(5, 5.1, 50), 0.3);
    expect(s.points.at(-1)?.bid).toBe(5.1);
    expect(s.held?.bid).toBe(50);
  });

  it('believes a new level once two later prices agree', () => {
    const s = screened(steps(5, 5.1, 9, 9.1, 9.2), 0.3);
    expect(s.points.map((p) => p.bid)).toEqual([5, 5.1, 9, 9.1, 9.2]);
    expect(s.held).toBeUndefined();
  });

  it('expects a split: a 10-for-1 at a tenth of the price is no jump', () => {
    expect(screened(steps(100, 101, 10.2), 0.3, [{ day: d(3), bid: 10 }]).points.map((p) => p.bid)).toEqual([100, 101, 10.2]);
  });

  it('lets ordinary moves through', () => {
    expect(screened(steps(100, 120, 100, 125), 0.3).held).toBeUndefined();
  });
});

describe('screening a price', () => {
  const list = (bids: number[]) => series('step', bids.map((bid, i) => ({ day: `2026-10-0${i + 1}` as Day, bid })));

  it('forgets a jump once a later price is back in line', () => {
    const s = screened(list([100, 1000, 100]), 0.3);
    expect(s.held).toBeUndefined();
    expect(s.points.map((p) => p.bid)).toEqual([100, 100]);
  });

  it('raises no alarm over a print still on the old basis after a split', () => {
    const s = screened(list([100, 100]), 0.6, [{ day: '2026-10-02' as Day, bid: 2 }]);
    expect(s.held).toBeUndefined();
    expect(s.points).toHaveLength(1);
  });
});
