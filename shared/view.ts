// What GET /api/v1/view returns: everything the overview shows, every period at once, already computed. Times
// are absolute so a cached copy still tells its true age. Shared by the server and every client.

export type Period = 'd' | 'w' | 'm' | 'ytd' | 'y' | 'all';
// An ISO 4217 code. Nothing assumes lira: each user's profile names a home currency.
export type Ccy = string;
export type Freshness = 'live' | 'pending' | 'stale' | 'failed';
export type ClassId = 'gold' | 'fx' | 'deposit' | 'fund' | 'bist' | 'crypto' | 'us';
export const CLASSES: ClassId[] = ['gold', 'fx', 'fund', 'deposit', 'bist', 'crypto', 'us'];
export type Unit = 'g' | 'piece' | 'share' | 'coin' | 'cash';

export const PERIODS: readonly Period[] = ['d', 'w', 'm', 'ytd', 'y', 'all'];

export type Names = { en: string; tr: string };
// An amount in each of the view's display currencies.
export type Money = Record<Ccy, number>;

// A return against one yardstick, and the gain in that yardstick's own currency. `ret` is null when no money was
// in the scope over the window.
export interface Measured {
  ret: number | null;
  gain: number;
  // Since purchase on the total, once there's a year of history: the same result as a yearly rate.
  perYear?: number | null;
}

// Against flat home currency, flat dollars, home CPI, and US CPI. `realUsd` is empty until US CPI has arrived.
export interface Returns {
  home: Measured;
  usd: Measured;
  real: Measured & { estimated: boolean };
  realUsd: Measured & { estimated: boolean };
}

export interface BenchmarkView {
  id: string;
  names: Names;
  // The benchmark's own return on the same money, shown in either display currency.
  ret: Record<Ccy, number | null>;
  // How far the portfolio is ahead of it, with both sides in each display currency.
  ahead: Record<Ccy, number | null>;
  // What the same money would be worth today had it all gone here.
  worth: Record<Ccy, number | null>;
  // The same two as yearly rates, under the same condition as Measured.perYear.
  retPerYear?: Record<Ccy, number | null>;
  aheadPerYear?: Record<Ccy, number | null>;
  estimated: boolean;
}

export interface TradeView {
  id: string;
  day: string;
  kind: 'buy' | 'sell';
  qty: number;
  // Per unit, in `ccy`.
  price: number;
  ccy: Ccy;
  // What changed hands, at that day's bank rate.
  amount: Money;
  // What was held once this was done.
  held: number;
  // Recorded by setting a balance, so it isn't a trade with a result of its own.
  balance?: boolean;
}

export interface HoldingView {
  id: string;
  ticker: string;
  // Shown instead of the ticker when an asset has none, such as a term deposit.
  label?: Names;
  names: Names;
  cls: ClassId;
  unit: Unit;
  quote: Ccy;
  qty: number;
  // Per unit in each display currency, at bank sides. Equal when the asset has one price, as a fund does.
  bid: Money;
  ask: Money;
  // Foreign cash shows its pair rate, home currency per unit, instead of a price.
  pair?: { bid: number; ask: number };
  value: Money;
  // What today's quantity cost at the rates of the days it was bought; null for cash.
  costBasis: Money | null;
  avgCost: { amount: number; ccy: Ccy } | null;
  firstBought: string | null;
  source: string | null;
  // The day of a price the user corrected, while that is still the price in use.
  priceEdit?: string;
  // Every price the user corrected, newest first.
  priceEdits?: { day: string; price: number }[];
  trades: TradeView[];
}

// What one sale made: its proceeds against the oldest lots it closed, fees apart, at each day's rate.
export interface SaleView {
  // The entry behind it, which is also a trade.
  id: string;
  day: string;
  qty: number;
  price: Money;
  proceeds: Money;
  cost: Money;
  gain: Money;
}

// Every sale of one asset, whether any of it is still held.
export interface RealizedView {
  id: string;
  ticker: string;
  names: Names;
  sales: SaleView[];
  trades: TradeView[];
}

// How much of the portfolio may sit in one place before it's worth saying so, as shares of 1.
export interface Limits {
  holding: number;
  cls: number;
  currency: number;
}

export interface RiskView {
  kind: 'holding' | 'class' | 'currency';
  // A ticker, a class id, or what a currency share moves with: a currency code or GOLD.
  what: string;
  share: number;
  limit: number;
}

// A price kept out of the totals because it jumped too far, until later prices confirm it.
export interface SuspectView {
  ticker: string;
  day: string;
  price: number;
  // The price still in use.
  kept: number;
  ccy: Ccy;
}

export interface SourceView {
  id: string;
  names: Names;
  state: Freshness;
  asOf: string | null;
  fetchedAt: string | null;
  error: string | null;
}

// What the portfolio was worth on each day beside what the same money would be elsewhere, in one display currency.
export interface ChartLines {
  value: number[];
  // Money in less money out, starting from what the window opened with.
  invested: number[];
  benchmarks: Record<string, number[]>;
}

export interface ChartView {
  days: string[];
  lines: Record<Ccy, ChartLines>;
}

// The share of the portfolio each class should hold. Empty until the user sets them.
export type Targets = Partial<Record<ClassId, number>>;

export interface AllocationView {
  cls: ClassId;
  share: number;
  target: number;
  // What buying or selling would take to reach the target. Negative is a sale.
  change: Money;
}

export interface PeriodView {
  // Absent for a window too short to draw.
  chart?: ChartView;
  returns: Returns;
  benchmarks: BenchmarkView[];
  holdings: Record<string, Returns>;
  moved: { id: string; ticker: string; label?: Names; gain: Money }[];
}

export interface AssetView {
  id: string;
  market: string;
  symbol: string;
  quote: Ccy;
  names: Names;
}

// One ledger entry as the user recorded it. Which fields are present depends on `kind`.
export interface EntryView {
  id: string;
  day: string;
  broker: string;
  kind: 'buy' | 'sell' | 'deposit' | 'withdraw' | 'convert' | 'dividend' | 'interest' | 'fee' | 'depositOpen';
  ccy: Ccy;
  asset?: string | null;
  qty?: number;
  price?: number;
  fee?: number;
  funding?: 'cash' | 'external';
  amount?: number;
  from?: Ccy;
  sold?: number;
  bought?: number;
  gross?: number;
  tax?: number;
  rate?: number;
  matures?: string;
}

// How the user arranged the overview: asset classes, and holdings within them.
export interface Order {
  classes: string[];
  holdings: string[];
}

export interface View {
  today: string;
  sample: boolean;
  home: Ccy;
  // The currencies amounts can be shown in, home first.
  display: Ccy[];
  // Bank rates in the home currency, which convert every amount shown in another.
  fx: Record<Ccy, { bid: number; ask: number }>;
  value: Money;
  holdings: HoldingView[];
  realized: { total: Money; fees: Money; byYear: { year: string; gain: Money }[]; assets: RealizedView[] };
  order: Order;
  suspects: SuspectView[];
  risks: RiskView[];
  limits: Limits;
  targets: Targets;
  allocation: AllocationView[];
  // The screen choices last made on any device: language, theme, period, column and currency.
  ui: Record<string, string>;
  // Held but with no price yet, so missing from every total.
  unpriced: string[];
  periods: Record<Period, PeriodView>;
  sources: SourceView[];
}
