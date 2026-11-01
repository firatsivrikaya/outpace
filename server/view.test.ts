import { describe, expect, it } from 'vitest';
import { openLedger, openMarket } from './db.ts';
import { DEFAULT_PROFILE, type Day } from './domain.ts';
import { addEntry } from './entries.ts';
import { CPI_SERIES } from './feeds/cpi.ts';
import { FX_SERIES } from './feeds/tcmb.ts';
import { view } from './view.ts';

const d = (s: string) => s as Day;
const NOW = Date.parse('2026-06-15T12:00:00Z');

const setup = () => {
  const market = openMarket(':memory:');
  const ledger = openLedger(':memory:');
  market.putPoints(FX_SERIES.USD, [{ day: d('2025-01-01'), bid: 40, ask: 40 }]);
  market.putPoints(FX_SERIES.EUR, [{ day: d('2025-01-01'), bid: 45, ask: 45 }]);
  market.putPoints(CPI_SERIES, [{ day: d('2025-01-01'), bid: 100 }, { day: d('2026-01-01'), bid: 130 }]);
  return { market, ledger };
};

describe('what moved, as the screen gets it', () => {
  it('names a fee with no asset as Fees, in both languages and every currency', () => {
    const { market, ledger } = setup();
    addEntry(market, ledger, { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 1000 }, 'money');
    addEntry(market, ledger, { kind: 'fee', day: '2026-06-01', ccy: 'TRY', asset: null, amount: 80 }, 'charge');
    const { moved } = view(market, ledger, DEFAULT_PROFILE, NOW).periods.m;
    expect(moved.find((m) => m.id === 'fees')).toEqual({ id: 'fees', ticker: 'Fees', label: { en: 'Fees', tr: 'Ücretler' }, gain: { TRY: -80, USD: -2 } });
  });

  it('leaves the row out when there was no such fee', () => {
    const { market, ledger } = setup();
    addEntry(market, ledger, { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 1000 }, 'money');
    expect(view(market, ledger, DEFAULT_PROFILE, NOW).periods.m.moved.map((m) => m.id)).not.toContain('fees');
  });
});
