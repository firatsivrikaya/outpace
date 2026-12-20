import { describe, expect, it } from 'vitest';
import { PERIODS } from '../../../shared/view.ts';
import { sampleView } from './sample.ts';

describe('the sample portfolio', () => {
  const view = sampleView(Date.parse('2026-10-31T12:00:00Z'));

  it('has today\'s prices just after midnight in Istanbul, while UTC is still on yesterday', () => {
    const night = sampleView(Date.parse('2026-11-05T21:30:00Z'));
    expect(night.today).toBe('2026-11-06');
    expect(night.periods.d.lastClose).toBeUndefined();
  });

  it('keeps inflation steady, so a week of it is a fraction of a percent', () => {
    const week = view.periods.w.benchmarks.find((b) => b.id === 'cpi')!.ret.TRY!;
    expect(Math.abs(week)).toBeLessThan(0.01);
  });

  it('is marked as a sample and prices everything', () => {
    expect(view.sample).toBe(true);
    expect(view.unpriced).toEqual([]);
    expect(view.holdings.length).toBeGreaterThan(10);
  });

  it('has a usable figure for every period, and every source up to date', () => {
    for (const p of PERIODS) {
      expect(view.periods[p].returns.home.ret).toEqual(expect.any(Number));
      expect(view.periods[p].returns.realUsd.ret).toEqual(expect.any(Number));
    }
    expect(view.sources.filter((s) => s.state !== 'live')).toEqual([]);
  });

  it('shows a failing source when asked to, for the warnings', () => {
    expect(sampleView(Date.parse('2026-10-31T12:00:00Z'), true).sources.find((s) => s.id === 'bist')?.state).toBe('failed');
  });

  it('agrees with itself: a row’s return is its value against its cost', () => {
    for (const h of view.holdings) {
      if (h.cost.kind !== 'position') {
        continue;
      }
      const ret = view.periods.all.holdings[h.id].home.ret!;
      expect(h.value.TRY / h.cost.basis.TRY - 1).toBeCloseTo(ret, 6);
    }
  });
});
