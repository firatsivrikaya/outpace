// A made-up portfolio for ?sample. None of it comes from a real account. It's a small ledger and made-up prices run
// through the real view(), so the sample can't disagree with the app.
import { BUILT_IN_ASSETS, DEFAULT_PROFILE, addDays, todayIn, type Asset, type AssetId, type Txn } from '../../../server/domain.ts';
import type { Ledger, MarketDb, SourceRow } from '../../../server/db.ts';
import { closesOf } from '../../../server/feeds/alpaca.ts';
import { CPI_SERIES, US_CPI_SERIES } from '../../../server/feeds/cpi.ts';
import { XAU_SERIES } from '../../../server/feeds/gold.ts';
import { FX_SERIES } from '../../../server/feeds/tcmb.ts';
import { pricing } from '../../../server/pricing.ts';
import { at, series, type Point } from '../../../server/series.ts';
import { view } from '../../../server/view.ts';
import type { Ccy, View } from '../../../shared/view.ts';

const HISTORY = 1500;

const stock = (id: string, quote: Ccy, en: string, tr: string, priceSeries = id): Asset => {
  const [market, symbol] = id.split(':');
  return { id: id as AssetId, market, symbol, quote, unit: 'share', names: { en, tr }, priceSeries };
};

const ASSETS = [
  stock('TEFAS:TTE', 'TRY', 'İş Portföy BIST technology equity fund', 'İş Portföy BIST Teknoloji Hisse Fonu'),
  stock('TEFAS:MAC', 'TRY', 'Marmara Capital equity fund', 'Marmara Capital Hisse Fonu'),
  stock('BIST:THYAO', 'TRY', 'Turkish Airlines', 'Türk Hava Yolları'),
  stock('BIST:ASELS', 'TRY', 'Aselsan', 'Aselsan'),
  stock('NASDAQ:QQQM', 'USD', 'Invesco Nasdaq 100', 'Invesco Nasdaq 100', closesOf('QQQM')),
  stock('NYSEARCA:SPY', 'USD', 'SPDR S&P 500', 'SPDR S&P 500', closesOf('SPY')),
];

// Each series today, and how much it grows in a year.
const MARKET: [string, number, number][] = [
  [FX_SERIES.USD, 49.7, 0.19],
  [FX_SERIES.EUR, 57.6, 0.22],
  [XAU_SERIES, 4050, 0.28],
  [CPI_SERIES, 3800, 0.3],
  [US_CPI_SERIES, 330, 0.03],
  ['TEFAS:TTE', 0.99, 0.45],
  ['TEFAS:MAC', 45, 0.38],
  ['BIST:THYAO', 273, 0.25],
  ['BIST:ASELS', 172, 0.6],
  [closesOf('QQQM'), 252, 0.2],
  [closesOf('SPY'), 690, 0.15],
  [closesOf('QQQ'), 610, 0.2],
  [closesOf('BIL'), 91, 0.045],
  ['BIST:XU100', 10_700, 0.3],
  ['TEFAS:GTL', 0.144, 0.42],
  ['CRYPTO:BTC', 80_000, 0.35],
  ['CRYPTO:ETH', 3000, 0.1],
];

// [asset, days ago, quantity]. A negative quantity is a sale.
const TRADES: [string, number, number][] = [
  ['GOLD:GAUTRY', 900, 25],
  ['GOLD:CEYREK', 600, 6],
  ['GOLD:CUMHURIYET', 500, 2],
  ['GOLD:BILEZIK22', 300, 10.5],
  ['TEFAS:TTE', 400, 200_000],
  ['TEFAS:TTE', 150, 20_000],
  ['TEFAS:TTE', 60, -35_500],
  ['TEFAS:MAC', 700, 2140],
  ['BIST:THYAO', 800, 400],
  ['BIST:ASELS', 450, 250],
  ['NASDAQ:QQQM', 1000, 20],
  ['NASDAQ:QQQM', 200, -2],
  ['NYSEARCA:SPY', 650, 4],
  ['CRYPTO:BTC', 500, 0.02],
  ['CRYPTO:ETH', 380, 0.4],
];

const SAMPLE_TARGETS = { fund: 0.3, bist: 0.15, us: 0.3, gold: 0.15, fx: 0.1 };

// With `behind`, two sources are late or failing, to show what the warnings look like.
export function sampleView(now = Date.now(), behind = false): View {
  // Istanbul's day, as the view uses: the UTC day lags it until 03:00.
  const day0 = todayIn(now);
  const dayAt = (ago: number) => addDays(day0, -ago);
  // Prices wobble from day to day. Inflation doesn't, or a single day would show percent-sized inflation.
  const pointsOf = (today: number, growth: number, smooth: boolean): Point[] => {
    const days = [...Array(HISTORY).keys()].filter((ago) => ago < 40 || ago % 7 === 0).reverse();
    return days.map((ago) => {
      const wobble = ago === 0 || smooth ? 1 : 1 + 0.02 * Math.sin(ago / 17 + today);
      return { day: dayAt(ago), bid: (today / (1 + growth) ** (ago / 365)) * wobble };
    });
  };
  const points = new Map(MARKET.map(([id, today, growth]) => [id, pointsOf(today, growth, id === CPI_SERIES || id === US_CPI_SERIES)]));
  const rows: Partial<Record<string, Partial<SourceRow>>> = behind
    ? {
        bist: { asOf: dayAt(1), error: 'No answer' },
        tefas: { asOf: dayAt(1) },
      }
    : {};
  const store = {
    points: (id: string) => points.get(id) ?? [],
    asset: (id: string) => ASSETS.find((a) => a.id === id) ?? null,
    source: (id: string): SourceRow => ({ id, fetchedAt: now - 120_000, attemptedAt: now - 120_000, asOf: dayAt(0), error: null, ...rows[id] }),
  } as unknown as MarketDb;

  const fx = { USD: series('step', points.get(FX_SERIES.USD)!), EUR: series('step', points.get(FX_SERIES.EUR)!) };
  const trades = TRADES.map(([id, ago, qty], i): Txn => {
    const asset = [...ASSETS, ...BUILT_IN_ASSETS].find((a) => a.id === id)!;
    const price = at(pricing(asset).build(store, fx, asset.priceSeries), dayAt(ago)).bid;
    return { id: `t${i}`, day: dayAt(ago), broker: 'sample', ccy: asset.quote, kind: qty > 0 ? 'buy' : 'sell', asset: asset.id, qty: Math.abs(qty), price, fee: 0, funding: 'external' };
  });
  const txns: Txn[] = [
    ...trades,
    { id: 'c1', day: dayAt(420), broker: 'sample', ccy: 'USD', kind: 'deposit', amount: 3200 },
    { id: 'c2', day: dayAt(300), broker: 'sample', ccy: 'EUR', kind: 'deposit', amount: 1550 },
    { id: 'c3', day: dayAt(90), broker: 'sample', ccy: 'TRY', kind: 'deposit', amount: 18_450 },
    { id: 'd1', day: dayAt(20), broker: 'sample', ccy: 'TRY', kind: 'depositOpen', amount: 200_000, rate: 0.42, tax: 0.1, matures: dayAt(-12), funding: 'external' },
  ];
  const ledger = { transactions: () => txns, pref: <T,>(key: string, parse: (raw: unknown) => T, fallback: T) => (key === 'targets' ? parse(SAMPLE_TARGETS) : fallback) } as unknown as Ledger;
  return { ...view(store, ledger, DEFAULT_PROFILE, now), sample: true };
}

