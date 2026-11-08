import { describe, expect, it } from 'vitest';
import { CASH_ASSETS, DEFAULT_PROFILE as TR, type Asset, type AssetId, type Day, type Txn } from './domain.ts';
import type { Benchmark } from './benchmarks.ts';
import { converter } from './money.ts';
import { positions } from './positions.ts';
import { buildReport, type Market } from './report.ts';
import { at, FLAT, series, type Point } from './series.ts';
import { yearlyReturn } from './outpace.ts';

const d = (s: string) => s as Day;
const pts = (rows: [string, number, number?][]): Point[] => rows.map(([day, bid, ask]) => ({ day: d(day), bid, ...(ask === undefined ? {} : { ask }) }));
const asset = (id: string, unit: Asset['unit']): Asset => ({
  id: id as AssetId,
  market: id.split(':')[0],
  symbol: id.split(':')[1],
  quote: 'TRY',
  unit,
  names: { en: id, tr: id },
  priceSeries: id,
});
let n = 0;
const txn = (asset: string, day: string, kind: 'buy' | 'sell', qty: number, price: number, fee = 0): Txn => ({
  id: String(++n),
  day: d(day),
  broker: 'manual',
  kind,
  asset: asset as AssetId,
  qty,
  price,
  ccy: 'TRY',
  fee,
  funding: 'external',
});
const flatEur = series('step', pts([['2000-01-01', 1]]));

describe('one gram gold buy', () => {
  const gold = asset('GOLD:GAUTRY', 'g');
  const market: Market = {
    prices: new Map([[gold.id, series('step', pts([['2025-03-01', 1990, 2000], ['2026-10-01', 4000, 4010]]))]]),
    fx: { USD: series('step', pts([['2025-03-01', 29.9, 30], ['2026-10-01', 39.9, 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2025-03-01', 100], ['2026-10-01', 150]])),
  };
  const cpi: Benchmark = { id: 'cpi', names: { en: 'CPI', tr: 'TÜFE' }, ccy: 'TRY', series: market.cpi };
  const r = buildReport([gold], [txn('GOLD:GAUTRY', '2025-03-01', 'buy', 10, 2000)], market, [cpi], 'all', d('2026-10-01'), TR);

  it('values 10 g at the ₺4,000 bid: ₺40,000, and $1,000 at the 40 ask', () => {
    expect(r.value.TRY).toBe(40_000);
    expect(r.value.USD).toBeCloseTo(1000, 9);
    expect(r.holdings[0]).toMatchObject({ qty: 10, bid: 4000, ask: 4010 });
  });

  it('TRY +100%: ₺40,000 / ₺20,000 - 1', () => {
    expect(r.returns.home.ret).toBeCloseTo(1, 12);
    expect(r.returns.home.gain).toBeCloseTo(20_000, 9);
  });

  it('USD +50%: ($40,000 / 40) / (₺20,000 / 30) - 1 = $1,000 / $666.67 - 1', () => {
    expect(r.returns.usd.ret).toBeCloseTo(0.5, 12);
    expect(r.returns.usd.gain).toBeCloseTo(1000 - 20_000 / 30, 9);
  });

  it('real +33.3%: ₺40,000 / (₺20,000 × 150 / 100) - 1, and TÜFE itself rose 50%', () => {
    expect(r.returns.real.ret).toBeCloseTo(1 / 3, 12);
    expect(r.returns.real.gain).toBeCloseTo(10_000, 9);
    expect(r.returns.real.estimated).toBe(false);
    expect(r.benchmarks).toMatchObject([
      { id: 'cpi', names: cpi.names, ret: { TRY: expect.closeTo(0.5, 12), USD: expect.any(Number) }, estimated: false },
    ]);
  });

  it('shows TÜFE’s return in dollars as its lira shadow valued today: (₺30,000 / 40) / (₺20,000 / 30) - 1 = +12.5%', () => {
    expect(r.benchmarks[0].ret.USD).toBeCloseTo(750 / (20_000 / 30) - 1, 12);
  });

  it('holding returns match the portfolio when it is the only holding', () => {
    expect(r.holdings[0].returns.home.ret).toBeCloseTo(1, 12);
    expect(r.holdings[0].returns.usd.ret).toBeCloseTo(0.5, 12);
    expect(r.holdings[0].returns.real.ret).toBeCloseTo(1 / 3, 12);
  });
});

describe('two buys and a partial sell', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const flatUsd = series('step', pts([['2000-01-01', 40]]));
  const market: Market = {
    prices: new Map([
      [fund.id, series('step', pts([['2025-01-01', 1], ['2025-04-01', 1.2], ['2025-07-01', 1.5], ['2025-09-01', 1.8], ['2025-10-01', 2]]))],
    ]),
    fx: { USD: flatUsd, EUR: flatEur },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2025-04-01', 110], ['2025-07-01', 120], ['2025-10-01', 132]])),
  };
  const txns = [
    txn('TEFAS:TTE', '2025-01-01', 'buy', 1000, 1, 5),
    txn('TEFAS:TTE', '2025-04-01', 'buy', 500, 1.2),
    txn('TEFAS:TTE', '2025-07-01', 'sell', 600, 1.5, 3),
  ];
  const report = (p: 'all' | 'ytd' | 'm') => buildReport([fund], txns, market, [], p, d('2025-10-01'), TR);

  it('holds 1000 + 500 - 600 = 900 shares worth 900 × ₺2 = ₺1,800', () => {
    expect(report('all').holdings[0].qty).toBe(900);
    expect(report('all').value.TRY).toBe(1800);
  });

  it('TRY: the gain over the most money ever in: (₺1,800 + ₺897 - ₺1,605) / ₺1,605', () => {
    expect(report('all').returns.home.ret).toBeCloseTo((1800 + 897 - 1605) / 1605, 9);
    expect(report('all').returns.home.gain).toBeCloseTo(1092, 9);
  });

  it('real: the same money base grown by TÜFE, so it stays below the plain return', () => {
    const { home, real } = report('all').returns;
    expect(real.ret).toBeGreaterThan(0);
    expect(real.ret).toBeLessThan(home.ret!);
  });

  it('cost basis: the sale takes 600 of the oldest lot, leaving 400 at ₺1 and 500 at ₺1.20: ₺1,000, ₺1.11 each', () => {
    const p = positions([fund], txns, converter(market.fx, 'TRY'), ['TRY', 'USD']).get(fund.id)!;
    expect(p.costBasis.TRY).toBeCloseTo(1000, 9);
    expect(p.costBasis.USD).toBeCloseTo(1000 / 40, 9);
    expect(p.avgCost).toEqual({ amount: expect.closeTo(1000 / 900, 12), ccy: 'TRY' });
    expect(p.firstBought).toBe('2025-01-01');
    expect(p.trades.map((t) => [t.kind, t.qty, t.amount.TRY])).toEqual([['buy', 1000, 1000], ['buy', 500, 600], ['sell', 600, 900]]);
  });

  it('ytd chains what was invested: fee, then ₺1 → ₺1.20, ₺1.20 → ₺1.50 with the sale, ₺1.50 → ₺2', () => {
    expect(report('ytd').t0).toBe('2024-12-31');
    expect(report('ytd').returns.home.ret).toBeCloseTo((1000 / 1005) * ((1800 - 600) / 1000) * ((1350 + 897) / 1800) * (1800 / 1350) - 1, 9);
  });

  it('m: v0 = 900 × ₺1.80 on 1 Sep, no flows; TRY 1800/1620 - 1, real against CPI 132/(120 × 1.1^(2/3))', () => {
    const r = report('m');
    expect(r.t0).toBe('2025-09-01');
    expect(r.returns.home.ret).toBeCloseTo(1 / 9, 12);
    expect(r.returns.real.ret).toBeCloseTo(1800 / (1620 * 1.1 ** (1 / 3)) - 1, 12);
  });
});

describe('a benchmark verdict', () => {
  // ₺3,000 at 30 and ₺4,000 at 40 are $100 each; the index goes 100 → 110 → 120 and the holding ends at ₺12,000
  // at 50, which is $240. The dollar shadow is 100 × 120/100 + 100 × 120/110 = 2520/11. The second buy was in for
  // 215 of the window's 366 days.
  const fund = asset('TEFAS:TTE', 'share');
  const days = ['2025-01-02', '2025-06-02', '2026-01-02'];
  const usdtry = [30, 40, 50];
  const spx = [100, 110, 120];
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([[days[0], 100], [days[1], 100], [days[2], 12_000 / 70]]))]]),
    fx: { USD: series('step', pts(days.map((day, i) => [day, usdtry[i], usdtry[i]]))), EUR: flatEur },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2026-02-01', 130]])),
  };
  const txns = [txn('TEFAS:TTE', days[0], 'buy', 30, 100), txn('TEFAS:TTE', days[1], 'buy', 40, 100)];
  const inUsd: Benchmark = { id: 'spx', names: { en: 'S&P 500', tr: 'S&P 500' }, ccy: 'USD', series: series('step', pts(days.map((day, i) => [day, spx[i]]))) };
  const inTry: Benchmark = { id: 'spx', names: { en: 'S&P 500', tr: 'S&P 500' }, ccy: 'TRY', series: series('step', pts(days.map((day, i) => [day, spx[i] * usdtry[i]]))) };
  const [usd] = buildReport([fund], txns, market, [inUsd], 'all', d(days[2]), TR).benchmarks;
  const [lira] = buildReport([fund], txns, market, [inTry], 'all', d(days[2]), TR).benchmarks;

  it('says what the same money would be worth, in each currency', () => {
    expect(usd.worth.USD).toBeGreaterThan(0);
    expect(lira.worth.TRY).toBeGreaterThan(0);
  });

  it('holds although the plain TRY and USD returns differ', () => {
    const r = buildReport([fund], txns, market, [], 'y', d(days[2]), TR);
    expect(r.returns.home.ret).toBeCloseTo(12_000 / 7000 - 1, 2);
    expect(r.returns.usd.ret).toBeCloseTo((75 / 100) * (240 / 175) - 1, 2);
  });
});

describe('a user whose home currency is the dollar', () => {
  // 10 QQQM bought at $100 now trade at $120; a euro costs $1.10 to sell and $1.12 to buy; US CPI rose 10%.
  const qqqm: Asset = { ...asset('NASDAQ:QQQM', 'share'), quote: 'USD' };
  const market: Market = {
    prices: new Map([[qqqm.id, series('step', pts([['2025-01-02', 100], ['2026-01-02', 120]]))]]),
    fx: { EUR: series('step', pts([['2000-01-01', 1.1, 1.12]])) },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 110]])),
  };
  const buy: Txn = { ...txn('NASDAQ:QQQM', '2025-01-02', 'buy', 10, 100), ccy: 'USD' };
  const r = buildReport([qqqm], [buy], market, [], 'all', d('2026-01-02'), { home: 'USD', display: ['USD', 'EUR'] });

  it('measures the home return in dollars and needs no lira rate at all', () => {
    expect(r.returns.home.ret).toBeCloseTo(0.2, 12);
    expect(r.returns.real.ret).toBeCloseTo(1200 / 1100 - 1, 12);
  });

  it('shows amounts in dollars and in euros at the euro ask', () => {
    expect(r.value).toEqual({ USD: 1200, EUR: expect.closeTo(1200 / 1.12, 9) });
  });
});

describe('a 10-for-1 split during a holding', () => {
  // 10 shares at $1,000 on 2 January. On 3 March the raw price drops to $101, so 100 shares are worth $10,100.
  const stock: Asset = { ...asset('NASDAQ:ABC', 'share'), quote: 'USD' };
  const market: Market = {
    prices: new Map([[stock.id, series('step', pts([['2025-01-02', 1000], ['2025-03-03', 101]]))]]),
    splits: new Map([[stock.id, [{ day: d('2025-03-03'), bid: 10 }]]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 100]])),
  };
  const buy: Txn = { ...txn('NASDAQ:ABC', '2025-01-02', 'buy', 10, 1000), ccy: 'USD' };
  const sell: Txn = { ...txn('NASDAQ:ABC', '2025-04-01', 'sell', 50, 101), ccy: 'USD' };

  it('is a 1% gain, not a 90% loss', () => {
    const r = buildReport([stock], [buy], market, [], 'all', d('2025-06-01'), TR);
    expect(r.holdings[0].qty).toBeCloseTo(100, 12);
    expect(r.returns.usd.ret).toBeCloseTo(0.01, 12);
  });

  it('counts a day before the split at the old share count', () => {
    const r = buildReport([stock], [buy], market, [], 'm', d('2025-03-02'), TR);
    expect(r.holdings[0].qty).toBe(10);
  });

  it('counts a sale after the split in split shares: 50 of the 100 leaves $5,000, $100 a share', () => {
    const p = positions([stock], [buy, sell], converter(market.fx, 'TRY'), ['TRY', 'USD'], market.splits).get(stock.id)!;
    expect(p.costBasis.USD).toBeCloseTo(5000, 9);
    expect(p.avgCost.amount).toBeCloseTo(100, 9);
  });
});

describe('lots', () => {
  const stock: Asset = { ...asset('NASDAQ:ABC', 'share'), quote: 'USD' };
  const fx = { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur };
  const buy = (day: string, qty: number, price: number, fee = 0): Txn => ({ ...txn('NASDAQ:ABC', day, 'buy', qty, price, fee), ccy: 'USD' });
  const sell = (day: string, qty: number, price: number): Txn => ({ ...txn('NASDAQ:ABC', day, 'sell', qty, price), ccy: 'USD' });
  const of = (txns: Txn[]) => positions([stock], txns, converter(fx, 'TRY'), ['TRY', 'USD']).get(stock.id)!;

  it('leaves the fee out of the average, as tickr and brokers do: 6 at $296.46 plus $1.50 is still $296.46', () => {
    expect(of([buy('2026-10-15', 6, 296.46, 1.5)]).avgCost.amount).toBeCloseTo(296.46, 9);
  });

  it('forgets a position once it is sold out', () => {
    const p = of([buy('2025-01-02', 10, 100), sell('2025-02-03', 10, 200), buy('2025-03-03', 2, 150)]);
    expect(p.avgCost.amount).toBeCloseTo(150, 9);
    expect(p.firstBought).toBe('2025-03-03');
  });

  it('gets a day right when its sell sorts before its buy', () => {
    const p = of([buy('2025-01-02', 10, 100), sell('2025-02-03', 10, 200), buy('2025-02-03', 5, 190)]);
    expect(p.avgCost.amount).toBeCloseTo(190, 9);
  });

  it('lets a deposit fill an overdrawn balance first: $30 out then $100 in leaves a $70 lot, so dollars never lose against dollars', () => {
    const money = (id: string, day: string, kind: 'deposit' | 'withdraw', amount: number): Txn => ({ id, day: day as Day, broker: 'b', ccy: 'USD', kind, amount });
    const held = positions([stock], [money('a', '2025-01-02', 'withdraw', 30), money('b', '2025-01-03', 'deposit', 100)], converter(fx, 'TRY'), ['TRY', 'USD']);
    expect(held.get('CASH:USD' as AssetId)!.lots.map((lot) => lot.qty)).toEqual([70]);
  });
});

describe('a large deposit on the last day', () => {
  // ₺1,000 of a fund falls 10% today, the day ₺1,000,000 of cash is entered.
  const fund = asset('TEFAS:TTE', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2025-01-01', 1], ['2025-06-01', 0.9]]))], [CASH_ASSETS[0].id, FLAT]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 100]])),
  };
  const txns: Txn[] = [txn('TEFAS:TTE', '2025-01-01', 'buy', 1000, 1), { id: 'dep', day: d('2025-06-01'), broker: 'manual', kind: 'deposit', ccy: 'TRY', amount: 1_000_000 }];
  const r = buildReport([CASH_ASSETS[0], fund], txns, market, [], 'd', d('2025-06-01'), TR);

  it('leaves today’s percentage to what was invested: -10%, not -0.01%', () => {
    expect(r.returns.home.ret).toBeCloseTo(-0.1, 12);
  });

  it('keeps the gain in money: -₺100', () => {
    expect(r.returns.home.gain).toBeCloseTo(-100, 9);
  });
});

describe('a position traded in and out', () => {
  // 10 at $100 doubles and is sold, taking out $2,000. Then 1 is bought back at $100 and stays at $100.
  const stock: Asset = { ...asset('NASDAQ:ABC', 'share'), quote: 'USD' };
  const market: Market = {
    prices: new Map([[stock.id, series('step', pts([['2025-01-02', 100], ['2025-02-03', 200], ['2025-03-03', 100]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 110]])),
  };
  const txns: Txn[] = [
    { ...txn('NASDAQ:ABC', '2025-01-02', 'buy', 10, 100), ccy: 'USD' },
    { ...txn('NASDAQ:ABC', '2025-02-03', 'sell', 10, 200), ccy: 'USD' },
    { ...txn('NASDAQ:ABC', '2025-03-03', 'buy', 1, 100), ccy: 'USD' },
  ];
  const held = buildReport([stock], txns, market, [], 'all', d('2025-06-02'), TR).holdings[0].returns;

  it('since purchase is the open lot against its cost: $100 / $100, so 0%, as a broker shows it', () => {
    expect(held.usd.ret).toBeCloseTo(0, 12);
    expect(held.home.ret).toBeCloseTo(0, 12);
  });

  it('over a window it is what the holding did: +100% through the sale', () => {
    const y = buildReport([stock], txns, market, [], 'y', d('2025-06-02'), TR).holdings[0].returns;
    expect(y.usd.ret).toBeCloseTo(1, 12);
  });

  it('keeps the gain in money: $100 held + $2,000 out - $1,100 in = $1,000', () => {
    expect(held.usd.gain).toBeCloseTo(1000, 9);
  });

  it('charges inflation only for the days it was held', () => {
    const y = buildReport([stock], txns, market, [], 'y', d('2025-06-02'), TR).holdings[0].returns;
    expect(y.real.ret).toBeGreaterThan(0.93);
    expect(y.real.ret).toBeLessThan(0.97);
  });
});

describe('after inflation, in dollars', () => {
  const stock: Asset = { ...asset('NASDAQ:ABC', 'share'), quote: 'USD', priceSeries: 'ABC' };
  const fx = { USD: series('step', pts([['2025-01-01', 40]])), EUR: flatEur };
  const prices = new Map([[stock.id, series('step', pts([['2025-01-02', 100], ['2026-01-02', 110]]))]]);
  const cpi = series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 130], ['2026-02-01', 133]]));
  const usCpi = series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 103], ['2026-02-01', 103.3]]));
  const buy: Txn = { ...txn('NASDAQ:ABC', '2025-01-02', 'buy', 1, 100), ccy: 'USD' };

  it('measures dollars against US inflation: +10% over +3% is +6.8%', () => {
    const r = buildReport([stock], [buy], { prices, fx, cpi, usCpi }, [], 'all', '2026-01-02' as Day, TR);
    expect(r.holdings[0].returns.realUsd.ret).toBeCloseTo(1.1 / (at(usCpi, '2026-01-02' as Day).bid / at(usCpi, '2025-01-02' as Day).bid) - 1, 9);
  });

  it('stays empty until US inflation has arrived', () => {
    const r = buildReport([stock], [buy], { prices, fx, cpi }, [], 'all', '2026-01-02' as Day, TR);
    expect(r.returns.realUsd.ret).toBeNull();
  });
});

describe('money taken out', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2025-01-01', 1], ['2025-12-01', 1.2], ['2026-01-01', 1.2]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2024-12-01', 100], ['2026-01-01', 100]])),
  };
  const txns = [txn('TEFAS:TTE', '2025-01-01', 'buy', 100_000, 1), { ...txn('TEFAS:TTE', '2025-12-01', 'sell', 75_000, 1.2), funding: 'external' as const }];

  it('leaves a true 20% at 20%, where dividing by what is left said 200%', () => {
    const r = buildReport([fund], txns, market, [], 'all', d('2026-01-01'), TR);
    expect(r.returns.home.gain).toBeCloseTo(20_000, 6);
    expect(r.returns.home.ret).toBeCloseTo(0.2, 2);
  });
});

describe('a yardstick that starts after the first entry', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2020-01-01', 1], ['2026-01-01', 2]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 110]])),
    usCpi: series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 103]])),
  };
  const spy: Benchmark = { id: 'spx', names: { en: 'S&P 500', tr: 'S&P 500' }, ccy: 'USD', series: series('step', pts([['2025-01-01', 100]])) };
  const r = buildReport([fund], [txn('TEFAS:TTE', '2020-01-01', 'buy', 10, 1)], market, [spy], 'all', d('2026-01-01'), TR);

  it('empties only what it can\'t measure', () => {
    expect(r.value.TRY).toBe(20);
    expect(r.returns.home.ret).toBeCloseTo(1, 9);
    expect(r.returns.real.ret).toBeNull();
    expect(r.returns.realUsd.ret).toBeNull();
    expect(r.benchmarks[0]).toMatchObject({ worth: { TRY: null, USD: null }, ret: { TRY: null, USD: null } });
  });
});

describe('the yearly rate', () => {
  const d0 = d('2024-01-01');
  const d1 = d('2025-01-01');
  const d2 = d('2026-01-01');

  it('is 10% when ₺100 becomes ₺110 in a year', () => {
    expect(yearlyReturn([{ day: d1, amount: 100 }], 110, d2, FLAT)).toBeCloseTo(0.1, 6);
  });

  it('counts two buys for as long as each was in: ₺100 and ₺110 at 10% a year make ₺242', () => {
    expect(yearlyReturn([{ day: d0, amount: 100 }, { day: d1, amount: 110 }], 121 + 121, d2, FLAT)).toBeCloseTo(0.1, 3);
  });

  it('isn\'t inflated by money taken out: 20% over a year stays 20% however much left at the end', () => {
    expect(yearlyReturn([{ day: d1, amount: 100 }, { day: d2, amount: -90 }], 30, d2, FLAT)).toBeCloseTo(0.2, 6);
  });

  it('beyond a yardstick that rose 10%, ₺100 becoming ₺121 is 10% a year', () => {
    const yardstick = series('cpi', pts([['2025-01-01', 100], ['2026-01-01', 110], ['2026-02-01', 111]]));
    expect(yearlyReturn([{ day: d1, amount: 100 }], 121, d2, yardstick)).toBeCloseTo(0.1, 6);
  });
});

describe('the chart', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2025-01-01', 1], ['2025-01-15', 2]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2024-12-01', 100], ['2026-01-01', 200]])),
  };
  const r = buildReport([fund], [txn('TEFAS:TTE', '2025-01-01', 'buy', 100, 1)], market, [], 'all', d('2025-01-22'), TR);

  it('runs from the first entry to today, weekly, with what the money became and what went in', () => {
    expect(r.chart?.days).toEqual(['2025-01-01', '2025-01-08', '2025-01-15', '2025-01-22']);
    expect(r.chart?.lines.TRY.value).toEqual([100, 100, 200, 200]);
    expect(r.chart?.lines.TRY.invested).toEqual([100, 100, 100, 100]);
  });

  it('is left out of a window too short to draw', () => {
    expect(buildReport([fund], [], market, [], 'd', d('2025-01-22'), TR).chart).toBeUndefined();
  });
});

describe('what a sale made', () => {
  const stock: Asset = { ...asset('NASDAQ:ABC', 'share'), quote: 'USD' };
  const fx = { USD: series('step', pts([['2025-01-01', 40], ['2025-06-01', 50]])), EUR: flatEur };
  const trade = (kind: 'buy' | 'sell', day: string, qty: number, price: number): Txn => ({ ...txn('NASDAQ:ABC', day, kind, qty, price, 1.5), ccy: 'USD' });
  const held = (txns: Txn[], splits = new Map()) => positions([stock], txns, converter(fx, 'TRY'), ['TRY', 'USD'], splits).get(stock.id)!;

  it('sets the proceeds against the oldest lot, fees apart, at each day\'s rate', () => {
    const [sale] = held([trade('buy', '2025-02-03', 10, 100), trade('buy', '2025-03-03', 10, 200), trade('sell', '2025-07-01', 10, 300)]).sales;
    expect(sale.gain.USD).toBeCloseTo(2000, 9);
    expect(sale.gain.TRY).toBeCloseTo(3000 * 50 - 1000 * 40, 9);
    expect(sale.cost.USD).toBeCloseTo(1000, 9);
  });

  it('leaves out money taken with Set balance, which nobody chose as a sale', () => {
    expect(held([trade('buy', '2025-02-03', 10, 100), { ...trade('sell', '2025-07-01', 4, 120), broker: 'balance' }]).sales).toEqual([]);
  });

  it('is kept once the position has gone', () => {
    expect(held([trade('buy', '2025-02-03', 10, 100), trade('sell', '2025-07-01', 10, 90)]).sales[0].gain.USD).toBeCloseTo(-100, 9);
  });

  it('follows a split: 10 at $100 become 20, and selling all at $60 makes $200', () => {
    const splits = new Map([[stock.id, pts([['2025-05-01', 2]])]]);
    expect(held([trade('buy', '2025-02-03', 10, 100), trade('sell', '2025-07-01', 20, 60)], splits).sales[0].gain.USD).toBeCloseTo(200, 9);
  });
});

describe('a lira benchmark seen in dollars', () => {
  // ₺1,000 goes in at 40 and at 44 a year apart, so the second buy is smaller in dollars. The holding and a lira index both
  // double over the two years while the dollar goes from 40 to 50.
  const fund = asset('TEFAS:TTE', 'share');
  const days = ['2024-01-02', '2025-01-02', '2026-01-02'];
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([[days[0], 100], [days[1], 100], [days[2], 150]]))]]),
    fx: { USD: series('step', pts([[days[0], 40, 40], [days[1], 44, 44], [days[2], 50, 50]])), EUR: flatEur },
    cpi: series('cpi', pts([['2023-12-01', 100], ['2026-02-01', 130]])),
  };
  const bist: Benchmark = { id: 'bist', names: { en: 'BIST 100', tr: 'BIST 100' }, ccy: 'TRY', series: series('step', pts([[days[0], 100], [days[1], 120], [days[2], 200]])) };
  const txns = [txn('TEFAS:TTE', days[0], 'buy', 10, 100), txn('TEFAS:TTE', days[1], 'buy', 10, 100)];
  const [b] = buildReport([fund], txns, market, [bist], 'all', d(days[2]), TR).benchmarks;

  it('turns the same money into dollars at the last day\'s rate', () => {
    expect(b.worth.USD).toBeCloseTo(b.worth.TRY! / 50, 6);
  });
});

describe('a holding with no price', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const lost = asset('BIST:NEWCO', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2026-01-01', 1], ['2026-02-01', 1.5]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2025-12-01', 100], ['2026-03-01', 103]])),
  };
  const txns = [txn('TEFAS:TTE', '2026-01-01', 'buy', 100, 1), txn('BIST:NEWCO', '2026-01-05', 'buy', 1000, 50)];
  const r = buildReport([fund, lost], txns, market, [], 'all', d('2026-02-01'), TR);

  it('stays out of the money as well as the value, so it can\'t read as a loss', () => {
    expect(r.value.TRY).toBe(150);
    expect(r.returns.home.gain).toBeCloseTo(50, 9);
    expect(r.unpriced).toEqual(['NEWCO']);
  });
});

describe('a fund bought before its price history starts', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2025-01-05', 3]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2024-01-01', 100], ['2026-01-01', 110]])),
  };

  it('draws it at its first known price, not as nothing', () => {
    const r = buildReport([fund], [txn('TEFAS:TTE', '2024-06-01', 'buy', 10, 3)], market, [], 'all', d('2025-01-10'), TR);
    expect(r.chart?.lines.TRY.value[0]).toBe(30);
  });
});

describe('a yearly rate with nothing to rate', () => {
  it('is empty when the money came and went at once', () => {
    const day = d('2025-01-01');
    expect(yearlyReturn([{ day, amount: 100 }, { day, amount: -100 }], 0, d('2026-01-01'), FLAT)).toBeNull();
  });
});

describe('a holding\'s yearly return', () => {
  const fund = asset('TEFAS:TTE', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2024-01-02', 100], ['2026-01-02', 144]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2023-12-01', 100], ['2026-02-01', 130]])),
  };
  const report = (today: string) => buildReport([fund], [txn('TEFAS:TTE', '2024-01-02', 'buy', 10, 100)], market, [], 'all', d(today), TR).holdings[0].returns.home.perYear;

  it('turns +44% over two years into +20% a year', () => {
    expect(report('2026-01-02')).toBeCloseTo(0.2, 2);
  });

  it('stays empty under a year, where it would be a guess', () => {
    expect(report('2024-06-01')).toBeNull();
  });
});

describe('money that joins on a day it can\'t be priced at the close', () => {
  const fund = asset('TEFAS:AAA', 'share');
  const fx = { USD: series('step', pts([['2026-01-01', 40, 40]])), EUR: flatEur };
  const report = (prices: [string, number][], txns: Txn[], period: 'm' | 'all' = 'm', market: Partial<Market> = {}) =>
    buildReport([fund], txns, { prices: new Map([[fund.id, series('step', pts(prices))]]), fx, cpi: series('cpi', pts([['2026-01-01', 100], ['2026-02-01', 100]])), ...market }, [], period, d('2026-03-10'), TR);
  const flat: [string, number][] = [['2026-01-01', 100]];

  it('-4.7%, not -500%: 100 bought at 105 beside one held at 100, and the market never moved', () => {
    const r = report(flat, [txn('TEFAS:AAA', '2026-01-02', 'buy', 1, 100), txn('TEFAS:AAA', '2026-03-05', 'buy', 100, 105)]);
    expect(r.returns.home.ret).toBeCloseTo(10_100 / 10_600 - 1, 9);
  });

  it('+3%, not +303%: bought at yesterday\'s price on a day that closed 3% up', () => {
    const r = report([['2026-01-01', 100], ['2026-03-05', 103]], [txn('TEFAS:AAA', '2026-01-02', 'buy', 1, 100), txn('TEFAS:AAA', '2026-03-05', 'buy', 100, 100)]);
    expect(r.returns.home.ret).toBeCloseTo(0.03, 9);
  });

  it('keeps a day\'s whole fall when a large buy lands at the close', () => {
    const r = report([['2026-01-01', 100], ['2026-03-05', 90]], [txn('TEFAS:AAA', '2026-01-02', 'buy', 1, 100), txn('TEFAS:AAA', '2026-03-05', 'buy', 1000, 90)]);
    expect(r.returns.home.ret).toBeCloseTo(-0.1, 9);
  });

  it('never loses more than everything, whatever the fill', () => {
    const r = report(flat, [txn('TEFAS:AAA', '2026-01-02', 'buy', 1, 100), txn('TEFAS:AAA', '2026-03-03', 'buy', 100, 300), txn('TEFAS:AAA', '2026-03-05', 'buy', 1000, 300)]);
    expect(r.returns.home.ret).toBeGreaterThan(-1);
  });

  it('counts a split from the first price after it, so the value doesn\'t double overnight', () => {
    const splits = new Map([[fund.id, pts([['2026-03-10', 2]])]]);
    const held = [txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100)];
    expect(report(flat, held, 'm', { splits }).value.TRY).toBe(1000);
    expect(report([...flat, ['2026-03-10', 50]], held, 'm', { splits }).value.TRY).toBe(1000);
  });

  it('lists a holding sold out of during the period among what moved', () => {
    const r = report([['2026-01-01', 100], ['2026-03-05', 120]], [txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100), txn('TEFAS:AAA', '2026-03-05', 'sell', 10, 120)]);
    expect(r.holdings).toEqual([]);
    expect(r.moved.map((m) => [m.assetId, m.gain.TRY])).toEqual([['TEFAS:AAA', 200]]);
  });

  it('keeps the first purchase through a partial sale, and starts over after a full one', () => {
    const ids = (txns: Txn[]) => positions([fund], txns, converter(fx, 'TRY'), ['TRY']).get(fund.id)?.firstBought;
    const buy = txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100);
    expect(ids([buy, txn('TEFAS:AAA', '2026-02-02', 'buy', 10, 100), txn('TEFAS:AAA', '2026-02-10', 'sell', 12, 100)])).toBe('2026-01-02');
    expect(ids([buy, txn('TEFAS:AAA', '2026-02-02', 'sell', 10, 100), txn('TEFAS:AAA', '2026-02-10', 'buy', 5, 100)])).toBe('2026-02-10');
  });
});

describe('a day money joins while the dollar moves', () => {
  const fund = asset('TEFAS:AAA', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2026-01-01', 100], ['2026-03-05', 120]]))]]),
    fx: { USD: series('step', pts([['2000-01-01', 40], ['2026-03-05', 50]])), EUR: flatEur },
    cpi: series('cpi', pts([['2024-01-01', 100], ['2026-01-01', 110]])),
  };
  const returns = (paid: number) => buildReport([fund], [txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100), txn('TEFAS:AAA', '2026-03-05', 'buy', 10, paid)], market, [], 'm', d('2026-03-10'), TR).returns;

  it('reads the same in dollars as in lira over the rate, when ₺110 was a fair price: 1.20 × 40/50', () => {
    const { home, usd } = returns(110);
    expect(home.ret).toBeCloseTo(0.2, 12);
    expect(usd.ret).toBeCloseTo(1.2 * (40 / 50) - 1, 12);
  });

  it('does the same when ₺130 was more than fair and the new money lost at once', () => {
    const { home, usd } = returns(130);
    expect(1 + usd.ret!).toBeCloseTo((1 + home.ret!) * (40 / 50), 12);
    expect(home.ret).toBeLessThan(0.2);
  });
});

describe('a fee that names no asset', () => {
  const fund = asset('TEFAS:AAA', 'share');
  const market: Market = {
    prices: new Map([[fund.id, series('step', pts([['2026-01-01', 100], ['2026-03-05', 120]]))], ...CASH_ASSETS.map((a): [AssetId, typeof FLAT] => [a.id, FLAT])]),
    fx: { USD: series('step', pts([['2000-01-01', 40]])), EUR: flatEur },
    cpi: series('cpi', pts([['2024-01-01', 100], ['2026-01-01', 110]])),
  };
  const fee = (id: string, day: string, amount: number): Txn => ({ id, day: d(day), broker: 'manual', kind: 'fee', asset: null, ccy: 'TRY', amount });
  const moved = (txns: Txn[]) => buildReport([...CASH_ASSETS, fund], txns, market, [], 'm', d('2026-03-10'), TR);
  const buy = txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100);

  it('gets its own row in what moved, so the rows add up to the gain', () => {
    const r = moved([buy, fee('old', '2026-01-03', 5), fee('a', '2026-03-02', 7), fee('b', '2026-03-03', 3)]);
    expect(r.moved.map((m) => [m.assetId, m.gain.TRY])).toEqual([['CASH:TRY', 0], ['TEFAS:AAA', 200], [null, -10]]);
    expect(r.moved.reduce((sum, m) => sum + m.gain.TRY, 0)).toBeCloseTo(r.returns.home.gain, 9);
  });

  it('adds no row when none fell in the window', () => {
    expect(moved([buy, fee('old', '2026-01-03', 5)]).moved.map((m) => m.assetId)).toEqual(['CASH:TRY', 'TEFAS:AAA']);
  });
});

describe('a chain through awkward days', () => {
  const fund = asset('TEFAS:AAA', 'share');
  const cash = CASH_ASSETS.find((a) => a.id === 'CASH:TRY')!;
  const flatFx = { USD: series('step', pts([['2026-01-01', 40, 40]])), EUR: flatEur };
  const entry = (day: string, kind: 'deposit' | 'withdraw', amount: number): Txn => ({ id: String(++n), day: d(day), broker: 'manual', kind, ccy: 'TRY', amount });
  const report = (prices: [string, number][], txns: Txn[]) =>
    buildReport([fund, cash], txns, { prices: new Map([[fund.id, series('step', pts(prices))], [cash.id, FLAT]]), fx: flatFx, cpi: series('cpi', pts([['2026-01-01', 100], ['2026-02-01', 100]])) }, [], 'y', d('2026-03-10'), TR);
  const fromCash = (t: Txn) => ({ ...t, funding: 'cash' }) as Txn;
  const flat: [string, number][] = [['2026-01-01', 100]];

  it('counts a same-day buy and sell at their full size: +9%, not +900%', () => {
    const r = report(flat, [txn('TEFAS:AAA', '2026-02-02', 'buy', 10, 100), txn('TEFAS:AAA', '2026-02-02', 'sell', 9, 110)]);
    expect(r.returns.home.ret).toBeCloseTo(0.09, 9);
  });

  it('survives a same-day round trip from nothing: a 1% loss stays 1%', () => {
    const r = report(flat, [txn('TEFAS:AAA', '2026-02-02', 'buy', 10, 100), txn('TEFAS:AAA', '2026-02-02', 'sell', 10, 99)]);
    expect(r.returns.home.ret).toBeCloseTo(-0.01, 9);
  });

  it('reads 0% when cash is overdrawn and filled, because no price moved', () => {
    const r = report(flat, [entry('2026-01-02', 'deposit', 1000), entry('2026-01-05', 'withdraw', 1500), entry('2026-02-02', 'deposit', 500), entry('2026-02-20', 'deposit', 5000)]);
    expect(r.returns.home.ret).toBeCloseTo(0, 9);
  });

  it('follows the fund when a buy comes before its deposit: +10%, not 0% or +10000%', () => {
    const r = report([['2026-01-01', 100], ['2026-01-20', 110]], [fromCash(txn('TEFAS:AAA', '2026-01-05', 'buy', 10, 100)), entry('2026-02-02', 'deposit', 1000)]);
    expect(r.returns.home.ret).toBeCloseTo(0.1, 9);
  });

  it('charges a fee on a down day too: -12.2%, not -10%', () => {
    const r = report([['2026-01-01', 100], ['2026-03-05', 90]], [txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100), txn('TEFAS:AAA', '2026-03-05', 'buy', 10, 90, 45)]);
    expect(r.returns.home.ret).toBeCloseTo((0.9 * 1800) / (900 + 945) - 1, 9);
  });

  it('never reaches -100% from a fee on empty cash', () => {
    const fee: Txn = { id: String(++n), day: d('2026-01-05'), broker: 'manual', kind: 'fee', ccy: 'TRY', amount: 50, asset: null } as Txn;
    expect(report(flat, [fee, entry('2026-02-02', 'deposit', 1000)]).returns.home.ret).toBeGreaterThan(-1);
  });

  it('measures since purchase on the most money ever in, until that money has aged a year', () => {
    const early = [['2026-01-01', 100], ['2026-02-01', 1000], ['2026-03-05', 900]] as [string, number][];
    const txns = [txn('TEFAS:AAA', '2026-01-02', 'buy', 1, 100), txn('TEFAS:AAA', '2026-03-02', 'buy', 100, 1000)];
    const r = buildReport([fund], txns, { prices: new Map([[fund.id, series('step', pts(early))]]), fx: flatFx, cpi: series('cpi', pts([['2026-01-01', 100], ['2026-02-01', 100]])) }, [], 'all', d('2026-03-10'), TR);
    expect(r.returns.home.ret).toBeCloseTo((101 * 900 - 100_100) / 100_100, 9);
  });

  it('shows no yearly rate until the money itself has been in for a year', () => {
    const today = '2028-03-10';
    const twoYears = buildReport([fund], [txn('TEFAS:AAA', '2026-02-02', 'buy', 1, 100), txn('TEFAS:AAA', '2028-03-01', 'buy', 1000, 100)], { prices: new Map([[fund.id, series('step', pts([['2026-01-01', 100], ['2028-03-05', 103]]))]]), fx: flatFx, cpi: series('cpi', pts([['2026-01-01', 100], ['2026-02-01', 100]])) }, [], 'all', d(today), TR);
    expect(twoYears.returns.home.perYear).toBeUndefined();
  });
});

describe('a buy from cash not yet deposited', () => {
  const fund = asset('TEFAS:AAA', 'share');
  const on = ['2025-01-01', '2025-04-01', '2025-07-01', '2025-10-01', '2026-01-02'];
  const line = (values: number[]) => series('step', pts(on.map((day, i) => [day, values[i], values[i]])));
  const usd = line([30, 34, 39, 45, 50]);
  const market: Market = {
    prices: new Map([[fund.id, line([100, 110, 125, 120, 150])], ...CASH_ASSETS.map((a): [AssetId, typeof FLAT] => [a.id, FLAT])]),
    fx: { USD: usd, EUR: usd },
    cpi: series('cpi', pts([['2024-12-01', 100], ['2026-01-01', 140]])),
  };
  const buy = (day: string, qty: number, price: number, funding: 'cash' | 'external'): Txn => ({ id: String(++n), day: d(day), broker: 'manual', kind: 'buy', asset: fund.id, qty, price, ccy: 'TRY', fee: 0, funding });
  const buys = (funding: 'cash' | 'external') => [buy(on[0], 10, 100, funding), buy(on[1], 10, 110, funding), buy(on[2], 5, 125, funding)];
  const report = (funding: 'cash' | 'external') => buildReport([...CASH_ASSETS, fund], buys(funding), market, [], 'y', d(on[4]), TR).returns;

  it('reads like money from outside on the day it was spent, in lira', () => {
    expect(report('cash').home.ret).toBeCloseTo(report('external').home.ret!, 9);
  });

  it('and in dollars, however the rate moved while the debt stood', () => {
    expect(report('cash').usd.ret).toBeCloseTo(report('external').usd.ret!, 9);
  });
});

describe('the yearly rate', () => {
  const flow = (day: string, amount: number) => ({ day: d(day), amount });

  it('reads a total loss as -100%, and a twelvefold year as +1100%', () => {
    expect(yearlyReturn([flow('2025-01-01', 100)], 0, d('2026-01-01'), FLAT)).toBe(-1);
    expect(yearlyReturn([flow('2025-01-01', 100)], 1200, d('2026-01-01'), FLAT)).toBeCloseTo(11, 6);
  });

  it('gives no answer when two rates fit equally', () => {
    expect(yearlyReturn([flow('2024-01-01', 100), flow('2025-01-01', -230)], -132, d('2026-01-01'), FLAT)).toBeNull();
  });
});

describe('a group of holdings', () => {
  const aaa = asset('TEFAS:AAA', 'share');
  const bbb = asset('TEFAS:BBB', 'share');
  const flatFx = { USD: series('step', pts([['2026-01-01', 40, 40]])), EUR: flatEur };
  const cpi = series('cpi', pts([['2026-01-01', 100], ['2026-02-01', 100]]));
  const prices = new Map([
    [aaa.id, series('step', pts([['2026-01-01', 100], ['2026-03-01', 120]]))],
    [bbb.id, series('step', pts([['2026-01-01', 100], ['2026-03-01', 90]]))],
  ]);
  const buys = [txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100), txn('TEFAS:BBB', '2026-01-02', 'buy', 30, 100)];
  const report = (period: 'all' | 'm') => buildReport([aaa, bbb], buys, { prices, fx: flatFx, cpi }, [], period, d('2026-03-10'), TR, () => 'fund');

  it('measures the group as one pot, not an average of its rows: 3,900 against 4,000 is -2.5%', () => {
    expect(report('all').groups.fund?.home.ret).toBeCloseTo(-0.025, 9);
    expect(report('m').groups.fund?.home.ret).toBeCloseTo(-0.025, 9);
  });

  it('gains add up to the rows', () => {
    const r = report('m');
    expect(r.groups.fund?.home.gain).toBeCloseTo(r.holdings.reduce((sum, h) => sum + h.returns.home.gain, 0), 9);
  });

  it('moves cash as its currencies did, weighted by what each is worth now', () => {
    const [lira, dollar] = ['CASH:TRY', 'CASH:USD'].map((id) => CASH_ASSETS.find((a) => a.id === id)!);
    const fx = { USD: series('step', pts([['2026-01-01', 40, 40], ['2026-03-01', 44, 44]])), EUR: flatEur };
    const deposit = (ccy: 'TRY' | 'USD', amount: number): Txn => ({ id: String(++n), day: d('2026-01-02'), broker: 'manual', kind: 'deposit', ccy, amount });
    const r = buildReport([lira, dollar], [deposit('TRY', 4400), deposit('USD', 100)], { prices: new Map([[lira.id, FLAT], [dollar.id, FLAT]]), fx, cpi }, [], 'm', d('2026-03-10'), TR, () => 'fx');
    expect(r.groups.fx?.home.ret).toBeCloseTo(0.05, 9);
  });

  it('leaves a cash balance below zero out of the class since purchase: it is a missing deposit, not a buy', () => {
    const [lira, euro] = ['CASH:TRY', 'CASH:EUR'].map((id) => CASH_ASSETS.find((a) => a.id === id)!);
    const fx = { USD: series('step', pts([['2026-01-01', 40, 40]])), EUR: series('step', pts([['2026-01-01', 45, 45], ['2026-03-01', 50, 50]])) };
    const convert: Txn = { id: String(++n), day: d('2026-01-02'), broker: 'manual', kind: 'convert', from: 'TRY', sold: 4500, ccy: 'EUR', bought: 100 };
    const r = buildReport([lira, euro], [convert], { prices: new Map([[lira.id, FLAT], [euro.id, FLAT]]), fx, cpi }, [], 'all', d('2026-03-10'), TR, () => 'fx');
    expect(r.groups.fx?.home.ret).toBeCloseTo(r.holdings.find((h) => h.assetId === euro.id)!.returns.home.ret!, 9);
  });
});

describe('Today before the day has a price', () => {
  const fund = asset('TEFAS:AAA', 'share');
  const coin = { ...asset('CRYPTO:BTC', 'share'), quote: 'TRY' as const };
  const flatFx = { USD: series('step', pts([['2026-01-01', 40, 40]])), EUR: flatEur };
  const cpi = series('cpi', pts([['2026-01-01', 100], ['2026-02-01', 100]]));
  const buys = [txn('TEFAS:AAA', '2026-01-02', 'buy', 10, 100), txn('CRYPTO:BTC', '2026-01-02', 'buy', 1, 100)];
  const fundPrices = series('step', pts([['2026-01-01', 100], ['2026-03-05', 100], ['2026-03-06', 110]]));
  const report = (today: string, coinPrices = series('step', pts([['2026-01-01', 100]]))) =>
    buildReport([fund, coin], buys, { prices: new Map([[fund.id, fundPrices], [coin.id, coinPrices]]), fx: flatFx, cpi }, [], 'd', d(today), TR);

  it('shows the last priced day’s move, not a flat zero', () => {
    const r = report('2026-03-07');
    expect(r.t0).toBe('2026-03-05');
    expect(r.holdings.find((h) => h.assetId === fund.id)!.returns.home.ret).toBeCloseTo(0.1, 9);
  });

  it('is plain today once the day has a price', () => {
    expect(report('2026-03-06').t0).toBe('2026-03-05');
  });

  it('isn’t moved by crypto or gold, which have a price every day', () => {
    const daily = series('step', pts([['2026-01-01', 100], ['2026-03-08', 120]]));
    expect(report('2026-03-08', daily).t0).toBe('2026-03-05');
    const gold = asset('GOLD:GAUTRY', 'g');
    const withGold = buildReport([fund, gold], [buys[0], txn('GOLD:GAUTRY', '2026-01-02', 'buy', 1, 100)], { prices: new Map([[fund.id, fundPrices], [gold.id, daily]]), fx: flatFx, cpi }, [], 'd', d('2026-03-08'), TR);
    expect(withGold.t0).toBe('2026-03-05');
  });
});
