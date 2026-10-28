export type Ccy = 'TRY' | 'USD' | 'EUR';
export type Day = string & { readonly __day: unique symbol };
export type AssetId = string & { readonly __assetId: unique symbol };
export type Period = 'd' | 'w' | 'm' | 'ytd' | 'y' | 'all';

export const CCYS: readonly Ccy[] = ['TRY', 'USD', 'EUR'];
export const PERIODS: readonly Period[] = ['d', 'w', 'm', 'ytd', 'y', 'all'];

export interface Asset {
  id: AssetId;
  market: string;
  symbol: string;
  quote: Ccy;
  unit: 'share' | 'g';
  names: { en: string; tr: string };
  priceSeries: string;
}

export interface Txn {
  id: string;
  assetId: AssetId;
  day: Day;
  kind: 'buy' | 'sell';
  qty: number;
  price: number;
  ccy: Ccy;
  fee: number;
}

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
  if (!(CCYS as string[]).includes(s)) {
    throw new Error(`Not a currency: ${s}`);
  }
  return s as Ccy;
}

export function parsePeriod(s: string): Period {
  if (!(PERIODS as string[]).includes(s)) {
    throw new Error(`Not a period: ${s}`);
  }
  return s as Period;
}

const toDay = (d: Date) => d.toISOString().slice(0, 10) as Day;
const utc = (day: Day) => new Date(`${day}T00:00:00Z`);

export const dayOfMs = (ms: number) => toDay(new Date(ms));
export const msOfDay = (day: Day) => utc(day).getTime();

export function addDays(day: Day, n: number) {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
}

// Clamps to the month's last day, so a month before 31 March is 28 or 29 February.
export function addMonths(day: Day, n: number) {
  const d = utc(day);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), last));
  return toDay(target);
}

// Prices and bank rates are Istanbul's, so "today" is the date there.
export const todayIn = (ms = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ms)) as Day;

// Months since year 0 as a real number: the 1st of a month is a whole number and each day adds an even share.
export function monthPos(day: Day) {
  const d = utc(day);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCFullYear() * 12 + d.getUTCMonth() + (d.getUTCDate() - 1) / days;
}
