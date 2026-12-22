// What GET /api/v1/view returns: everything the overview shows, every period at once, already computed. Times
// are absolute so a cached copy still tells its true age. Shared by the server and every client.

export type Day = string & { readonly __day: unique symbol };
export type AssetId = string & { readonly __assetId: unique symbol };
export type Period = 'd' | 'w' | 'm' | 'ytd' | 'y' | 'all';
// The currencies Outpace has rates for. Nothing assumes lira: each user's profile names a home currency.
export const CCYS = ['TRY', 'USD', 'EUR'] as const;
export type Ccy = (typeof CCYS)[number];
export const asCcy = (s: string | null | undefined) => CCYS.find((c) => c === s);
export type Freshness = 'live' | 'pending' | 'stale' | 'failed';
export type ClassId = 'gold' | 'fx' | 'deposit' | 'fund' | 'bist' | 'crypto' | 'us';
export const CLASSES: ClassId[] = ['gold', 'fx', 'fund', 'deposit', 'bist', 'crypto', 'us'];
export const UNITS = ['g', 'oz', 'piece', 'share', 'coin', 'cash'] as const;
export type Unit = (typeof UNITS)[number];

export const PERIODS: readonly Period[] = ['d', 'w', 'm', 'ytd', 'y', 'all'];

export type Names = { en: string; tr: string };
// An amount in each of the view's display currencies.
export type InEach<T> = Record<string, T>;
export type Money = InEach<number>;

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
  // The yardstick's own move over the window, seen from each display currency.
  ret: InEach<number | null>;
  worth: InEach<number | null>;
  retPerYear?: InEach<number | null>;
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
  heldAfter: number;
  fromBalance?: boolean;
  // What is still held from this buy, first in, first out, against what it cost.
  open?: { qty: number; cost: Money; value: Money };
}

// What today's quantity cost at the rates of the days it was bought.
export type Cost =
  | { kind: 'cash' }
  | { kind: 'deposit'; basis: Money; firstBought: string }
  | { kind: 'position'; basis: Money; avg: { amount: number; ccy: Ccy }; firstBought: string };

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
  cost: Cost;
  source: string | null;
  // The day of a price the user corrected, while that is still the price in use.
  priceEdit?: string;
  // Every price the user corrected, newest first.
  priceEdits?: { day: string; price: number }[];
  trades: TradeView[];
}

// What one sale made: its proceeds against the oldest lots it closed, fees apart, at each day's rate.
export interface SaleView {
  tradeId: string;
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

// `what` is a ticker, a class id, or what a currency share moves with: a currency code or GOLD.
export type RiskView = { share: number; limit: number } & ({ kind: 'holding'; what: string } | { kind: 'class'; what: ClassId } | { kind: 'currency'; what: string });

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
  lines: InEach<ChartLines>;
}

export type Targets = Partial<Record<ClassId, number>>;

export interface AllocationView {
  cls: ClassId;
  share: number;
  target: number;
  toBuy: Money;
}

// The Alpaca keys: none, in use, or no longer accepted. `byHand` when some were given outside the app.
export interface KeysView {
  state: 'none' | 'ok' | 'rejected';
  byHand: boolean;
}

export interface PeriodView {
  // Absent for a window too short to draw.
  chart?: ChartView;
  // Set on Today while no price has arrived for today: the move shown is this day's.
  lastClose?: string;
  returns: Returns;
  benchmarks: BenchmarkView[];
  holdings: Record<string, Returns>;
  // Each asset class, over the holdings it has now.
  classes: Partial<Record<ClassId, Returns>>;
  moved: { id: string; ticker: string; label?: Names; gain: Money }[];
}

export interface AssetView {
  id: string;
  market: string;
  symbol: string;
  quote: Ccy;
  names: Names;
}

// Where the money for a buy came from, or where a sale's proceeds went: cash already in the portfolio, or outside it.
type Funding = 'cash' | 'external';

interface Entry {
  id: string;
  day: Day;
  broker: string;
}

// What a person or a broker did. Amounts are in `ccy`; a conversion's are in the currency bought.
export type Txn = Entry &
  (
    | { kind: 'buy' | 'sell'; asset: AssetId; qty: number; price: number; ccy: Ccy; fee: number; funding: Funding }
    | { kind: 'deposit' | 'withdraw'; ccy: Ccy; amount: number }
    | { kind: 'convert'; from: Ccy; sold: number; ccy: Ccy; bought: number }
    | { kind: 'dividend' | 'interest'; asset: AssetId; ccy: Ccy; gross: number; tax: number }
    | { kind: 'fee'; asset: AssetId | null; ccy: Ccy; amount: number }
    // A term deposit: `rate` and `tax` are fractions, the rate a year on simple interest.
    | { kind: 'depositOpen'; ccy: Ccy; amount: number; rate: number; tax: number; matures: Day; funding: Funding }
  );

type Plain<V> = V extends Day | AssetId ? string : V;
type Unbranded<T> = { [K in keyof T]: Plain<T[K]> };

// One ledger entry as the user recorded it. JSON carries no brands, so days and asset ids arrive as plain text.
export type EntryView = Unbranded<Txn>;

// How the user arranged the overview: asset classes, and holdings within them. The investments page keeps its own
// order of classes in `sections`, and which of them are folded shut in `folded`.
export interface Order {
  classes: string[];
  holdings: string[];
  sections: string[];
  folded: string[];
}

export const VIEW_VERSION = 6;

export interface View {
  version: number;
  today: string;
  sample: boolean;
  home: Ccy;
  // The currencies amounts can be shown in, home first.
  display: Ccy[];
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
  // Added by the server, so the made-up portfolio has none.
  keys?: KeysView;
}
