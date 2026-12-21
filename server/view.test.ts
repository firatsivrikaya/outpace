import { describe, expect, it } from 'vitest';
import { openLedger, openMarket } from './db.ts';
import { DEFAULT_PROFILE, parseCcy, type Asset, type AssetId, type Day } from './domain.ts';
import { addEntry, setPrice } from './entries.ts';
import { closesOf, splitsOf } from './feeds/alpaca.ts';
import { CPI_SERIES } from './feeds/cpi.ts';
import { FX_SERIES } from './feeds/tcmb.ts';
import { DEFAULT_LIMITS } from './risks.ts';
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

describe('a currency', () => {
  it('is one Outpace has rates for', () => {
    expect(parseCcy('USD')).toBe('USD');
    expect(() => parseCcy('GBP')).toThrow('rates for');
    expect(() => parseCcy('')).toThrow('rates for');
  });
});

describe('stored choices that no longer parse', () => {
  it('fall back, and the view still answers', () => {
    const { market, ledger } = setup();
    addEntry(market, ledger, { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 1000 }, 'money');
    ledger.setPref('limits', { holding: 'lots', cls: 0.5, currency: 0.6 });
    ledger.setPref('targets', { fund: 0.2 });
    ledger.setPref('ui', ['tr']);
    ledger.setPref('order', { classes: 'gold', holdings: [] });
    ledger.setPref('prices', { 'TEFAS:AAA': 'high' });
    const { limits, targets, ui, order } = view(market, ledger, DEFAULT_PROFILE, NOW);
    expect({ limits, targets, ui, order }).toEqual({ limits: DEFAULT_LIMITS, targets: {}, ui: {}, order: { classes: [], holdings: [], sections: [], folded: [] } });
  });

  it('keeps a screen choice it can read and drops the rest', () => {
    const { market, ledger } = setup();
    ledger.setPref('ui', { lang: 'tr', period: 'a value far too long', stale: 'x' });
    expect(view(market, ledger, DEFAULT_PROFILE, NOW).ui).toEqual({ lang: 'tr' });
  });
});

describe('what a holding cost', () => {
  it('is nothing for cash, a total for a deposit, and a unit price too for anything else', () => {
    const { market, ledger } = setup();
    market.putPoints('TEFAS:FFF', [{ day: d('2026-01-05'), bid: 2 }]);
    addEntry(market, ledger, { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 1000 }, 'money');
    addEntry(market, ledger, { kind: 'depositOpen', day: '2026-01-05', ccy: 'TRY', amount: 500, rate: 0.4, tax: 0, matures: '2027-01-05', funding: 'cash' }, 'term');
    addEntry(market, ledger, { kind: 'buy', day: '2026-01-05', ccy: 'TRY', asset: 'TEFAS:FFF', qty: 100, price: 2, fee: 0, funding: 'cash' }, 'fund');
    const { holdings } = view(market, ledger, DEFAULT_PROFILE, NOW);
    expect(holdings.find((h) => h.cls === 'fx')?.cost).toEqual({ kind: 'cash' });
    expect(holdings.find((h) => h.cls === 'deposit')?.cost).toEqual({ kind: 'deposit', basis: { TRY: 500, USD: 12.5 }, firstBought: '2026-01-05' });
    expect(holdings.find((h) => h.cls === 'fund')?.cost).toEqual({ kind: 'position', basis: { TRY: 200, USD: 5 }, avg: { amount: 2, ccy: 'TRY' }, firstBought: '2026-01-05' });
  });
});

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

describe('a holding on an ex-date, before that day\'s first price', () => {
  const stock: Asset = { id: 'NASDAQ:ABC' as AssetId, market: 'NASDAQ', symbol: 'ABC', quote: 'USD', unit: 'share', names: { en: 'ABC', tr: 'ABC' }, priceSeries: closesOf('ABC') };
  const trade = (day: string, qty: number, price: number) => ({ kind: 'buy', day, ccy: 'USD', asset: stock.id, qty, price, fee: 0, funding: 'external' });
  const onTheMorning = () => {
    const { market, ledger } = setup();
    market.putAsset(stock);
    market.putPoints(closesOf('ABC'), [{ day: d('2026-01-05'), bid: 100 }, { day: d('2026-06-12'), bid: 120 }]);
    market.putPoints(splitsOf('ABC'), [{ day: d('2026-06-15'), bid: 2 }]);
    addEntry(market, ledger, trade('2026-01-05', 10, 100), 'old');
    return { market, ledger };
  };
  const row = ({ market, ledger }: ReturnType<typeof onTheMorning>) => {
    const h = view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((x) => x.id === stock.id)!;
    if (h.cost.kind !== 'position') {
      throw new Error('A stock is a position');
    }
    return { qty: h.qty, avgCost: h.cost.avg, costBasis: h.cost.basis };
  };

  it('pairs the old quantity with the old average cost', () => {
    const { qty, avgCost, costBasis } = row(onTheMorning());
    expect([qty, avgCost]).toEqual([10, { amount: 100, ccy: 'USD' }]);
    expect(costBasis.USD).toBeCloseTo(1000, 9);
  });

  it('counts shares bought that morning in old shares too: 4 at $50 are 2 at $100', () => {
    const setup = onTheMorning();
    addEntry(setup.market, setup.ledger, trade('2026-06-15', 4, 50), 'new');
    const { qty, avgCost } = row(setup);
    expect([qty, avgCost]).toEqual([12, { amount: 100, ccy: 'USD' }]);
  });

  it('moves both to the new shares once the price arrives', () => {
    const setup = onTheMorning();
    setup.market.putPoints(closesOf('ABC'), [{ day: d('2026-06-15'), bid: 60 }]);
    const { qty, avgCost } = row(setup);
    expect([qty, avgCost]).toEqual([20, { amount: 50, ccy: 'USD' }]);
  });
});

describe('each buy of a holding', () => {
  it('shows what its own units still held have made, first in, first out', () => {
    const { market, ledger } = setup();
    market.putPoints('TEFAS:GGG', [{ day: d('2026-01-05'), bid: 100 }, { day: d('2026-02-02'), bid: 80 }, { day: d('2026-03-02'), bid: 90 }]);
    const buy = (day: string, qty: number, price: number, id: string) =>
      addEntry(market, ledger, { kind: 'buy', day, ccy: 'TRY', asset: 'TEFAS:GGG', qty, price, fee: 0, funding: 'external' }, id);
    buy('2026-01-05', 10, 100, 'early');
    buy('2026-02-02', 10, 80, 'late');
    addEntry(market, ledger, { kind: 'sell', day: '2026-02-20', ccy: 'TRY', asset: 'TEFAS:GGG', qty: 4, price: 85, fee: 0, funding: 'external' }, 'sold');
    const fund = view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((h) => h.id === 'TEFAS:GGG')!;
    const open = (id: string) => fund.trades.find((t) => t.id === id)?.open;
    expect(open('early')).toEqual({ qty: 6, cost: expect.objectContaining({ TRY: 600 }), value: expect.objectContaining({ TRY: 540 }) });
    expect(open('late')).toEqual({ qty: 10, cost: expect.objectContaining({ TRY: 800 }), value: expect.objectContaining({ TRY: 900 }) });
    expect(open('sold')).toBeUndefined();
  });
});

describe('ounce gold', () => {
  it('is held in ounces at the dollar price: 2 oz at $3,000 is $6,000, and ₺240,000 at 40', () => {
    const { market, ledger } = setup();
    market.putPoints('GOLD:XAUUSD', [{ day: d('2026-01-05'), bid: 2500 }, { day: d('2026-06-14'), bid: 3000 }]);
    addEntry(market, ledger, { kind: 'buy', day: '2026-01-05', asset: 'GOLD:XAUUSD', qty: 2, price: 2500, fee: 0, funding: 'external', ccy: 'USD' }, 'b');
    const held = view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((h) => h.id === 'GOLD:XAUUSD');
    expect(held).toMatchObject({ qty: 2, unit: 'oz', quote: 'USD', cls: 'gold' });
    expect(held!.value.USD).toBeCloseTo(6000, 6);
    expect(held!.value.TRY).toBeCloseTo(240_000, 6);
  });
});

describe('a day its source has no price for', () => {
  const buy = (asset: string, day: string, qty: number, price: number, ccy = 'TRY') => ({ kind: 'buy', day, asset, qty, price, fee: 0, funding: 'cash', ccy });

  it('is worth what you paid until the source has a price: 100 bought at ₺1 before a history that starts at ₺3', () => {
    const { market, ledger } = setup();
    addEntry(market, ledger, { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 1000 }, 'money');
    addEntry(market, ledger, buy('TEFAS:AAA', '2026-01-05', 100, 1), 'b');
    market.putPoints('TEFAS:AAA', [{ day: d('2026-03-02'), bid: 3 }]);
    const v = view(market, ledger, DEFAULT_PROFILE, NOW);
    const { days, lines } = v.periods.all.chart!;
    const before = days.map((day, i) => ({ day, value: lines.TRY.value[i] })).filter((p) => p.day < '2026-03-02');
    expect(before.length).toBeGreaterThan(0);
    for (const p of before) {
      expect(p.value).toBeCloseTo(1000, 6);
    }
    expect(lines.TRY.value.at(-1)).toBeCloseTo(1200, 6);
    expect(v.holdings.find((h) => h.id === 'TEFAS:AAA')).not.toHaveProperty('priceEdit');
  });

  it('is worth your own price when the source never has one, and says the price is yours', () => {
    const { market, ledger } = setup();
    addEntry(market, ledger, { kind: 'deposit', day: '2026-01-05', ccy: 'TRY', amount: 1000 }, 'money');
    addEntry(market, ledger, buy('BIST:ZZGLD', '2026-01-05', 10, 20), 'b');
    const bought = view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((h) => h.id === 'BIST:ZZGLD');
    expect(bought).toMatchObject({ qty: 10, value: { TRY: 200 }, priceEdit: '2026-01-05' });
    setPrice(ledger, { asset: 'BIST:ZZGLD', day: '2026-06-10', price: 25 });
    const updated = view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((h) => h.id === 'BIST:ZZGLD');
    expect(updated).toMatchObject({ value: { TRY: 250 }, priceEdit: '2026-06-10' });
  });

  it('takes a price you type for a coin, until its source publishes the next one', () => {
    const { market, ledger } = setup();
    market.putPoints('CRYPTO:BTC', [{ day: d('2026-06-01'), bid: 100 }]);
    addEntry(market, ledger, { kind: 'deposit', day: '2026-06-01', ccy: 'USD', amount: 1000 }, 'money');
    addEntry(market, ledger, buy('CRYPTO:BTC', '2026-06-01', 1, 100, 'USD'), 'b');
    setPrice(ledger, { asset: 'CRYPTO:BTC', day: '2026-06-10', price: 150 });
    expect(view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((h) => h.id === 'CRYPTO:BTC')).toMatchObject({ value: { USD: 150 }, priceEdit: '2026-06-10' });
    market.putPoints('CRYPTO:BTC', [{ day: d('2026-06-12'), bid: 120 }]);
    const later = view(market, ledger, DEFAULT_PROFILE, NOW).holdings.find((h) => h.id === 'CRYPTO:BTC');
    expect(later).toMatchObject({ value: { USD: 120 } });
    expect(later).not.toHaveProperty('priceEdit');
  });
});
