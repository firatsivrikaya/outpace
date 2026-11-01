import { describe, expect, it } from 'vitest';
import type { Returns } from '../../../shared/view.ts';
import { benchmarksFor, returnsIn } from './returns.ts';

const measured = (ret: number) => ({ ret, gain: 0, estimated: false });
const r: Returns = { home: measured(1), usd: measured(2), real: measured(3), realUsd: measured(4) };

describe('returnsIn', () => {
  it('reads dollars for USD and home for any other currency', () => {
    expect(returnsIn(r, 'USD')).toEqual({ ret: r.usd, real: r.realUsd });
    expect(returnsIn(r, 'TRY')).toEqual({ ret: r.home, real: r.real });
    expect(returnsIn(r, 'EUR')).toEqual({ ret: r.home, real: r.real });
  });
});

describe('benchmarksFor', () => {
  it('compares each currency with its own inflation and idle money, and hides the other pair', () => {
    expect(benchmarksFor('USD')).toEqual({ inflation: 'uscpi', money: 'usmoney', hidden: ['cpi', 'deposit'] });
    expect(benchmarksFor('TRY')).toEqual({ inflation: 'cpi', money: 'deposit', hidden: ['uscpi', 'usmoney'] });
  });
});
