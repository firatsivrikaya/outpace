import { describe, expect, it } from 'vitest';
import { orderOf, setBalance, setOrder, setTargets, targetsOf } from './entries.ts';
import { openLedger, openMarket } from './db.ts';
import { CASH_ASSETS, DEFAULT_PROFILE as TR, type Asset, type AssetId, type Day, type Txn } from './domain.ts';
import { accrual, depositAsset, expand } from './ledger.ts';
import { buildReport, type Market } from './report.ts';
import { FLAT, series, type Point } from './series.ts';

const d = (s: string) => s as Day;
const id = (s: string) => s as AssetId;
const pts = (rows: [string, number, number?][]): Point[] => rows.map(([day, bid, ask]) => ({ day: d(day), bid, ...(ask === undefined ? {} : { ask }) }));
const asset = (s: string, quote: Asset['quote'], unit: Asset['unit']): Asset => ({
  id: id(s),
  market: s.split(':')[0],
  symbol: s.split(':')[1],
  quote,
  unit,
  names: { en: s, tr: s },
  priceSeries: s,
});
let n = 0;
type Body = Txn extends infer T ? (T extends Txn ? Omit<T, 'id' | 'broker' | 'day'> : never) : never;
const entry = (day: string, body: Body) => ({ id: String(++n), broker: 'midas', day: d(day), ...body }) as Txn;
const marketOf = (usdtry: [number, number], prices: [Asset, Point[]][], cpi: Point[] = pts([['2025-01-01', 100], ['2025-12-01', 100]])): Market => ({
  prices: new Map([...CASH_ASSETS.map((a) => [a.id, FLAT] as const), ...prices.map(([a, p]) => [a.id, series('step', p)] as const)]),
  fx: { USD: series('step', pts([['2000-01-01', ...usdtry]])), EUR: series('step', pts([['2000-01-01', 50]])) },
  cpi: series('cpi', cpi),
});
const holdingOf = (r: ReturnType<typeof buildReport>, s: string) => r.holdings.find((h) => h.assetId === s)!;

describe('a buy paid from cash already held', () => {
  // ₺20,000 goes in on 1 January and buys 10 g at ₺2,000 on 1 March. Gold ends at ₺4,000, TÜFE goes 100 → 110 → 150.
  const gold = asset('GOLD:GAUTRY', 'TRY', 'g');
  const market = marketOf(
    [40, 40],
    [[gold, pts([['2025-01-01', 2000], ['2025-10-01', 4000]])]],
    pts([['2025-01-01', 100], ['2025-03-01', 110], ['2025-10-01', 150]]),
  );
  const txns = [
    entry('2025-01-01', { kind: 'deposit', ccy: 'TRY', amount: 20_000 }),
    entry('2025-03-01', { kind: 'buy', asset: id('GOLD:GAUTRY'), qty: 10, price: 2000, ccy: 'TRY', fee: 0, funding: 'cash' }),
  ];
  const r = buildReport([...CASH_ASSETS, gold], txns, market, [], 'all', d('2025-10-01'), TR);

  it('counts the deposit as the only new money: ₺40,000 / ₺20,000 - 1 = +100%, not 0%', () => {
    expect(r.value.TRY).toBe(40_000);
    expect(r.returns.home.ret).toBeCloseTo(1, 12);
  });

  it('dates the portfolio’s money to the deposit: real 40,000 / (20,000 × 150/100) - 1 = +33.3%', () => {
    expect(r.returns.real.ret).toBeCloseTo(1 / 3, 12);
  });

  it('dates the gold’s money to the buy: real 40,000 / (20,000 × 150/110) - 1 = +46.7%', () => {
    expect(holdingOf(r, 'GOLD:GAUTRY').returns.real.ret).toBeCloseTo(110 / 75 - 1, 12);
  });

  it('lists the gold and not the spent cash', () => {
    expect(r.holdings.map((h) => h.assetId)).toEqual(['GOLD:GAUTRY']);
  });
});

describe('dollars converted to lira at a broker’s rate', () => {
  // $1,000 goes in and is sold for ₺39,500, a rate of 39.50 against the bank’s 39.90 bid and 40.00 ask.
  const txns = [
    entry('2025-01-01', { kind: 'deposit', ccy: 'USD', amount: 1000 }),
    entry('2025-02-01', { kind: 'convert', from: 'USD', sold: 1000, ccy: 'TRY', bought: 39_500 }),
  ];
  const r = buildReport(CASH_ASSETS, txns, marketOf([39.9, 40], []), [], 'all', d('2025-03-01'), TR);

  it('holds ₺39,500 and no dollars', () => {
    expect(r.holdings.map((h) => [h.assetId, h.qty])).toEqual([['CASH:TRY', 39_500]]);
  });

  it('shows the spread as a loss, not a withdrawal: TRY 39,500 / (1,000 × 39.90) - 1, ₺400 down', () => {
    expect(r.returns.home.ret).toBeCloseTo(39_500 / 39_900 - 1, 12);
    expect(r.returns.home.gain).toBeCloseTo(-400, 9);
  });

  it('USD (39,500 / 40) / 1,000 - 1 = -1.25%', () => {
    expect(r.returns.usd.ret).toBeCloseTo(-0.0125, 12);
  });
});

describe('a dividend with tax withheld', () => {
  // 10 QQQM at $100 bought with outside money; a $10 dividend pays $8.50 after 15% withholding. The price stays at $100.
  const qqqm = asset('NASDAQ:QQQM', 'USD', 'share');
  const txns = [
    entry('2025-01-02', { kind: 'buy', asset: id('NASDAQ:QQQM'), qty: 10, price: 100, ccy: 'USD', fee: 0, funding: 'external' }),
    entry('2025-06-02', { kind: 'dividend', asset: id('NASDAQ:QQQM'), ccy: 'USD', gross: 10, tax: 1.5 }),
  ];
  const r = buildReport([...CASH_ASSETS, qqqm], txns, marketOf([40, 40], [[qqqm, pts([['2025-01-02', 100]])]]), [], 'all', d('2025-07-01'), TR);

  it('is not new money for the portfolio: $1,008.50 / $1,000 - 1 = +0.85%', () => {
    expect(r.value.USD).toBeCloseTo(1008.5, 9);
    expect(r.returns.usd.ret).toBeCloseTo(0.0085, 12);
  });

  it('leaves QQQM’s price return alone: its price did not move, so 0%, as a broker shows it', () => {
    expect(holdingOf(r, 'NASDAQ:QQQM').returns.usd.ret).toBeCloseTo(0, 12);
  });

  it('is new money for the dollar cash it lands in, so that cash made 0%', () => {
    expect(holdingOf(r, 'CASH:USD').qty).toBeCloseTo(8.5, 12);
    expect(holdingOf(r, 'CASH:USD').returns.usd.ret).toBeCloseTo(0, 12);
  });
});

describe('interest on dollars', () => {
  // $1,000 earns $10 gross, $1 withheld.
  const txns = [
    entry('2025-01-01', { kind: 'deposit', ccy: 'USD', amount: 1000 }),
    entry('2025-02-01', { kind: 'interest', asset: id('CASH:USD'), ccy: 'USD', gross: 10, tax: 1 }),
  ];
  const r = buildReport(CASH_ASSETS, txns, marketOf([40, 40], []), [], 'all', d('2025-03-01'), TR);

  it('is a return on the cash itself: $1,009 / $1,000 - 1 = +0.9%', () => {
    expect(holdingOf(r, 'CASH:USD').returns.usd.ret).toBeCloseTo(0.009, 12);
    expect(r.returns.usd.ret).toBeCloseTo(0.009, 12);
  });
});

describe('expand', () => {
  const kinds: Txn[] = [
    entry('2025-01-01', { kind: 'buy', asset: id('BIST:THYAO'), qty: 3, price: 310.25, ccy: 'TRY', fee: 1.7, funding: 'cash' }),
    entry('2025-01-01', { kind: 'sell', asset: id('BIST:THYAO'), qty: 3, price: 330, ccy: 'TRY', fee: 1.8, funding: 'external' }),
    entry('2025-01-01', { kind: 'withdraw', ccy: 'EUR', amount: 12 }),
    entry('2025-01-01', { kind: 'fee', asset: null, ccy: 'USD', amount: 2 }),
  ];

  it('balances every kind', () => {
    for (const t of kinds) {
      expect(expand(t).reduce((s, p) => s + p.amount, 0)).toBeCloseTo(0, 9);
    }
  });

  it('refuses an entry that cannot balance', () => {
    expect(() => expand(entry('2025-01-01', { kind: 'convert', from: 'USD', sold: 1, ccy: 'TRY', bought: Number.NaN }))).toThrow();
  });

  it('refuses buying cash, which is what a conversion is for', () => {
    expect(() => expand(entry('2025-01-01', { kind: 'buy', asset: id('CASH:USD'), qty: 1, price: 40, ccy: 'TRY', fee: 0, funding: 'cash' }))).toThrow(/conversion/);
  });
});

describe('the entry store', () => {
  const deposit = (amount: number, entryId = 'a'): Txn => ({ id: entryId, day: d('2025-01-01'), broker: 'manual', kind: 'deposit', ccy: 'TRY', amount });

  it('ignores an entry recorded twice, refuses changing it in place, and lets an edit supersede it', () => {
    const store = openLedger(':memory:');
    store.record(deposit(100));
    store.record(deposit(100));
    expect(() => store.record(deposit(200))).toThrow(/supersede/);
    store.record(deposit(200, 'b'), 'a');
    expect(store.transactions()).toEqual([deposit(200, 'b')]);
  });

  it('refuses a second edit of the same entry', () => {
    const store = openLedger(':memory:');
    store.record(deposit(100));
    store.record(deposit(200, 'b'), 'a');
    expect(() => store.record(deposit(300, 'c'), 'a')).toThrow();
  });
});

describe('removing an entry', () => {
  const deposit: Txn = { id: 'a', day: d('2025-01-01'), broker: 'midas', kind: 'deposit', ccy: 'TRY', amount: 100 };

  it('hides it while keeping the record, and recording it again brings it back', () => {
    const store = openLedger(':memory:');
    store.record(deposit);
    store.remove('a');
    expect(store.transactions()).toEqual([]);
    store.record(deposit);
    expect(store.transactions()).toEqual([deposit]);
  });
});

describe('a term deposit', () => {
  // ₺100,000 from cash at 36.5% a year for 100 days: ₺10,000 gross, ₺1,500 withheld at 15%, ₺108,500 paid out.
  const open: Txn = { id: 'manual:abc-1', day: d('2025-01-01'), broker: 'manual', kind: 'depositOpen', ccy: 'TRY', amount: 100_000, rate: 0.365, tax: 0.15, matures: d('2025-04-11'), funding: 'external' };
  const asset = depositAsset(open as Extract<Txn, { kind: 'depositOpen' }>);
  const market = marketOf([40, 40], []);
  market.prices.set(asset.id, series('step', accrual(open as Extract<Txn, { kind: 'depositOpen' }>)));
  const at = (day: string) => buildReport([...CASH_ASSETS, asset], [open], market, [], 'all', d(day), TR);

  it('balances, with the payout on the maturity day', () => {
    const legs = expand(open);
    expect(legs.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(0, 9);
    expect(legs.find((p) => p.account.kind === 'income')?.day).toBe('2025-04-11');
  });

  it('halfway it is worth the principal plus half the net interest: ₺104,250', () => {
    const r = at('2025-02-20');
    expect(r.value.TRY).toBeCloseTo(104_250, 6);
    expect(r.returns.home.ret).toBeCloseTo(0.0425, 9);
  });

  it('on maturity it turns into ₺108,500 of cash by itself, and the return carries on: +8.5%', () => {
    const r = at('2025-05-01');
    expect(r.holdings.map((h) => [h.assetId, h.qty])).toEqual([['CASH:TRY', 108_500]]);
    expect(r.returns.home.ret).toBeCloseTo(0.085, 9);
  });

  it('refuses a maturity on or before its start', () => {
    expect(() => expand({ ...open, matures: open.day } as Txn)).toThrow();
  });
});

describe('dollar cash that keeps being spent', () => {
  // $1,000 goes in at ₺40 and is spent to the cent, leaving -$0.01 for a while. $100 then arrives at ₺50, and the rate ends at ₺55.
  const stock = asset('NASDAQ:ABC', 'USD', 'share');
  const fx = { USD: series('step', pts([['2025-01-01', 40], ['2025-03-01', 50], ['2025-05-01', 55]])), EUR: series('step', pts([['2000-01-01', 50]])) };
  const market: Market = { ...marketOf([40, 40], [[stock, pts([['2025-01-01', 100]])]]), fx };
  const txns = [
    entry('2025-01-01', { kind: 'deposit', ccy: 'USD', amount: 1000 }),
    entry('2025-01-02', { kind: 'buy', asset: stock.id, qty: 10.0001, price: 100, ccy: 'USD', fee: 0, funding: 'cash' }),
    entry('2025-03-01', { kind: 'deposit', ccy: 'USD', amount: 100 }),
  ];
  const report = (period: 'all' | 'm') => holdingOf(buildReport([...CASH_ASSETS, stock], txns, market, [], period, d('2025-05-15'), TR), 'CASH:USD').returns;

  it('since purchase is the dollars still held against what they cost: 55 / 50 - 1 = +10%, not -100%', () => {
    expect(report('all').home.ret).toBeCloseTo(0.1, 2);
    expect(report('all').usd.ret).toBeCloseTo(0, 2);
  });

  it('over a window is what the dollar did: 55 / 50 - 1 from April to May', () => {
    expect(report('m').home.ret).toBeCloseTo(0.1, 12);
    expect(report('m').usd.ret).toBeCloseTo(0, 12);
  });
});

describe('setting a cash balance', () => {
  const start = () => {
    const ledger = openLedger(':memory:');
    ledger.record({ id: 'a', day: d('2025-01-01'), broker: 'midas', kind: 'deposit', ccy: 'USD', amount: 300 });
    return ledger;
  };
  const set = (ledger: ReturnType<typeof openLedger>, amount: number, day = '2025-06-01') => setBalance(openMarket(':memory:'), ledger, { ccy: 'USD', amount, day }, 'b');

  it('records the rise as money in: $300 set to $1,000 is $700 in', () => {
    expect(set(start(), 1000)).toMatchObject({ kind: 'deposit', amount: 700, ccy: 'USD', day: '2025-06-01' });
  });

  it('records a fall as money out: $300 set to $100 is $200 out', () => {
    expect(set(start(), 100)).toMatchObject({ kind: 'withdraw', amount: 200 });
  });

  it('adds nothing when the balance is already right', () => {
    const ledger = start();
    expect(set(ledger, 300)).toBeNull();
    expect(ledger.transactions()).toHaveLength(1);
  });

  it('goes by the balance on that day, not today', () => {
    expect(set(start(), 50, '2024-06-01')).toMatchObject({ kind: 'deposit', amount: 50 });
  });

  it('refuses a negative balance', () => {
    expect(() => set(start(), -1)).toThrow();
  });
});

describe('target allocation', () => {
  it('keeps targets that add up to 100, and removes them when all are empty', () => {
    const ledger = openLedger(':memory:');
    setTargets(ledger, { bist: 0.5, gold: 0.5, fund: 0 });
    expect(targetsOf(ledger)).toEqual({ bist: 0.5, gold: 0.5 });
    expect(() => setTargets(ledger, { bist: 0.5 })).toThrow('add up to 100');
    expect(() => setTargets(ledger, { house: 1 })).toThrow('A target');
    expect(targetsOf(ledger)).toEqual({ bist: 0.5, gold: 0.5 });
    setTargets(ledger, { bist: 0, gold: 0 });
    expect(targetsOf(ledger)).toEqual({});
  });
});

describe('the overview order', () => {
  it('is kept in the ledger and refuses anything else', () => {
    const ledger = openLedger(':memory:');
    expect(orderOf(ledger)).toEqual({ classes: [], holdings: [], sections: [], folded: [] });
    // An order saved before the investments page had sections still reads.
    setOrder(ledger, { classes: ['us', 'gold'], holdings: ['x'] });
    expect(orderOf(ledger)).toEqual({ classes: ['us', 'gold'], holdings: ['x'], sections: [], folded: [] });
    setOrder(ledger, { classes: [], holdings: [], sections: ['crypto', 'us'], folded: ['us'] });
    expect(orderOf(ledger)).toMatchObject({ sections: ['crypto', 'us'], folded: ['us'] });
    expect(() => setOrder(ledger, { classes: 'us' })).toThrow();
  });
});
