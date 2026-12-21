import type { AssetId, Ccy, Day, Money, Period, Txn, Unit } from '../shared/view.ts';
import { asCcy, PERIODS } from '../shared/view.ts';

export type { AssetId, Ccy, Day, Period, Txn };
export { PERIODS };

// One amount per display currency.
export const inEach = (display: Ccy[], f: (ccy: Ccy) => number): Money => Object.fromEntries(display.map((c) => [c, f(c)]));

export interface Profile {
  // Amounts convert through it, and the real return uses its CPI.
  home: Ccy;
  display: Ccy[];
}

// Until profiles are stored, everyone is the first user: in Turkey, also watching dollars.
export const DEFAULT_PROFILE: Profile = { home: 'TRY', display: ['TRY', 'USD'] };

export interface Asset {
  id: AssetId;
  market: string;
  symbol: string;
  quote: Ccy;
  unit: Unit;
  names: { en: string; tr: string };
  priceSeries: string;
  // Other tickers people type for it. Search ranks them like the symbol.
  aliases?: string[];
}

// The exchanges Alpaca prices.
export const US_MARKETS = ['NASDAQ', 'NYSE', 'NYSEARCA', 'AMEX', 'BATS'];

export const cashOf = (ccy: Ccy) => `CASH:${ccy}` as AssetId;

// Who recorded a Set balance. Its fund movements are money coming and going, not trades someone chose to make.
export const BALANCE = 'balance';

// Funds and BIST stocks have no list here, so a code becomes an asset the first time it's used.
export const CREATED_ON_USE = ['TEFAS', 'BIST'];

// Cash is held like any other asset, at a price of 1 in its own currency.
export const CASH_ASSETS: Asset[] = (
  [
    ['TRY', 'Turkish lira', 'Türk lirası'],
    ['USD', 'US dollar', 'ABD doları'],
    ['EUR', 'Euro', 'Euro'],
  ] as const
).map(([ccy, en, tr]) => ({ id: cashOf(ccy), market: 'CASH', symbol: ccy, quote: ccy, unit: 'cash', names: { en, tr }, priceSeries: 'CASH' }));

// Priced without a catalog entry, so they exist before any list is downloaded.
export const BUILT_IN_ASSETS: Asset[] = [
  ...CASH_ASSETS,
  ...(
    [
      ['GAUTRY', 'g', 'Gram gold · 24 karat', 'Gram altın · 24 ayar'],
      ['CEYREK', 'piece', 'Quarter gold coin · 1.75 g, 22 karat', 'Çeyrek altın · 1,75 g, 22 ayar'],
      ['YARIM', 'piece', 'Half gold coin · 3.5 g, 22 karat', 'Yarım altın · 3,5 g, 22 ayar'],
      ['TAM', 'piece', 'Full gold coin · 7 g, 22 karat', 'Tam altın · 7 g, 22 ayar'],
      ['CUMHURIYET', 'piece', 'Republic gold coin · 22 karat', 'Cumhuriyet altını · 22 ayar'],
      ['ATA', 'piece', 'Ata gold coin · 22 karat', 'Ata altın · 22 ayar'],
      ['BILEZIK22', 'g', 'Gold bracelet · 22 karat', 'Bilezik · 22 ayar'],
    ] as const
  ).map(([symbol, unit, en, tr]): Asset => ({ id: `GOLD:${symbol}` as AssetId, market: 'GOLD', symbol, quote: 'TRY', unit, names: { en, tr }, priceSeries: `GOLD:${symbol}` })),
  // The troy ounce in dollars, as the world quotes gold. The lira products above are worked out from the same series.
  { id: 'GOLD:XAUUSD' as AssetId, market: 'GOLD', symbol: 'XAUUSD', aliases: ['ONS', 'GOLD'], quote: 'USD', unit: 'oz', names: { en: 'Ounce gold (XAU) · 31.1 g, 24 karat', tr: 'Ons altın (XAU) · 31,1 g, 24 ayar' }, priceSeries: 'GOLD:XAUUSD' },
  ...(
    [
      ['BTC', 'Bitcoin'],
      ['ETH', 'Ethereum'],
      ['BNB', 'BNB'],
      ['SOL', 'Solana'],
      ['XRP', 'XRP'],
      ['ADA', 'Cardano'],
      ['AVAX', 'Avalanche'],
      ['DOGE', 'Dogecoin'],
    ] as const
  ).map(([symbol, name]): Asset => ({ id: `CRYPTO:${symbol}` as AssetId, market: 'CRYPTO', symbol, quote: 'USD', unit: 'coin', names: { en: name, tr: name }, priceSeries: `CRYPTO:${symbol}` })),
];

const TXN_KINDS = ['buy', 'sell', 'deposit', 'withdraw', 'convert', 'dividend', 'interest', 'fee', 'depositOpen'] as const;

export function parseDay(s: string): Day {
  const t = Date.parse(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== s) {
    throw new Error(`Not a day: ${s}`);
  }
  return s as Day;
}

export function parseAssetId(s: string): AssetId {
  if (!/^[A-Z]+:[A-Z0-9.]+$/.test(s)) {
    throw new Error(`Not an asset id: ${s}`);
  }
  return s as AssetId;
}

export function parseCcy(s: string): Ccy {
  const ccy = asCcy(s);
  if (!ccy) {
    throw new Error(`${s} isn't a currency Outpace has rates for`);
  }
  return ccy;
}


const toDay = (d: Date) => d.toISOString().slice(0, 10) as Day;
const utc = (day: Day) => new Date(`${day}T00:00:00Z`);

export const dayOfMs = (ms: number) => toDay(new Date(ms));

// A report steps through the same few thousand days many times over, and Date round trips dominated its time.
const DAY_MS = 86_400_000;
const numbers = new Map<string, number>();
const days = new Map<number, Day>();
const numberOf = (day: Day) => {
  let n = numbers.get(day);
  if (n === undefined) {
    n = utc(day).getTime() / DAY_MS;
    numbers.set(day, n);
  }
  return n;
};
const dayOfNumber = (n: number) => {
  let day = days.get(n);
  if (day === undefined) {
    day = toDay(new Date(n * DAY_MS));
    days.set(n, day);
  }
  return day;
};

export const msOfDay = (day: Day) => numberOf(day) * DAY_MS;

export const addDays = (day: Day, n: number) => dayOfNumber(numberOf(day) + n);

// Clamps to the month's last day, so a month before 31 March is 28 or 29 February.
export function addMonths(day: Day, n: number) {
  const d = utc(day);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), last));
  return toDay(target);
}

// Prices and bank rates are Istanbul's, so "today" is the date there.
const ISTANBUL = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
export const todayIn = (ms = Date.now()) => ISTANBUL.format(new Date(ms)) as Day;

// Months since year 0 as a real number: the 1st of a month is a whole number and each day adds an even share.
const positions = new Map<string, number>();
export function monthPos(day: Day) {
  let pos = positions.get(day);
  if (pos === undefined) {
    const d = utc(day);
    const length = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    pos = d.getUTCFullYear() * 12 + d.getUTCMonth() + (d.getUTCDate() - 1) / length;
    positions.set(day, pos);
  }
  return pos;
}

const num = (v: unknown, what: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`Not a number: ${what}`);
  }
  return v;
};

export function parseTxn(raw: unknown): Txn {
  const r = raw as Record<string, unknown>;
  if (typeof r?.id !== 'string' || typeof r.broker !== 'string' || !(TXN_KINDS as readonly unknown[]).includes(r.kind)) {
    throw new Error(`Not an entry: ${JSON.stringify(raw)}`);
  }
  const base = { id: r.id, day: parseDay(String(r.day)), broker: r.broker, ccy: parseCcy(String(r.ccy)) };
  const kind = r.kind as Txn['kind'];
  switch (kind) {
    case 'buy':
    case 'sell':
      if (r.funding !== 'cash' && r.funding !== 'external') {
        throw new Error(`Entry ${r.id}: funding must be cash or external`);
      }
      return { ...base, kind, asset: parseAssetId(String(r.asset)), qty: num(r.qty, 'qty'), price: num(r.price, 'price'), fee: num(r.fee, 'fee'), funding: r.funding };
    case 'deposit':
    case 'withdraw':
      return { ...base, kind, amount: num(r.amount, 'amount') };
    case 'convert':
      return { ...base, kind, from: parseCcy(String(r.from)), sold: num(r.sold, 'sold'), bought: num(r.bought, 'bought') };
    case 'dividend':
    case 'interest':
      return { ...base, kind, asset: parseAssetId(String(r.asset)), gross: num(r.gross, 'gross'), tax: num(r.tax, 'tax') };
    case 'fee':
      return { ...base, kind, asset: r.asset == null ? null : parseAssetId(String(r.asset)), amount: num(r.amount, 'amount') };
    case 'depositOpen':
      if (r.funding !== 'cash' && r.funding !== 'external') {
        throw new Error(`Entry ${r.id}: funding must be cash or external`);
      }
      return { ...base, kind, amount: num(r.amount, 'amount'), rate: num(r.rate, 'rate'), tax: num(r.tax, 'tax'), matures: parseDay(String(r.matures)), funding: r.funding };
  }
}
