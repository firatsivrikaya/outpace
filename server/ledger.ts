import { addDays, cashOf, msOfDay, type Asset, type AssetId, type Ccy, type Day, type Txn } from './domain.ts';
import type { Point } from './series.ts';

type TermDeposit = Extract<Txn, { kind: 'depositOpen' }>;

const daysOf = (t: TermDeposit) => (msOfDay(t.matures) - msOfDay(t.day)) / 86_400_000;
const grossOf = (t: TermDeposit) => (t.amount * t.rate * daysOf(t)) / 365;

// Each deposit is its own asset, known only to this ledger.
export function depositAsset(t: TermDeposit): Asset {
  const days = daysOf(t);
  const rate = Number((t.rate * 100).toFixed(2));
  const date = (locale: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(t.matures));
  return {
    id: `DEPOSIT:${t.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 24)}` as AssetId,
    market: 'DEPOSIT',
    symbol: `${days}D`,
    quote: t.ccy,
    unit: 'cash',
    names: { en: `${days}-day deposit · ${rate}% a year · matures ${date('en-GB')}`, tr: `${days} gün vadeli · yıllık %${rate} · vade ${date('tr-TR')}` },
    priceSeries: 'DEPOSIT',
  };
}

// What the deposit is worth each day: interest after tax builds evenly up to maturity.
export function accrual(t: TermDeposit): Point[] {
  const days = daysOf(t);
  const net = grossOf(t) * (1 - t.tax);
  return Array.from({ length: days + 1 }, (_, i) => ({ day: addDays(t.day, i), bid: t.amount + (net * i) / days }));
}

type Account =
  | { kind: 'holding'; broker: string; of: AssetId }
  | { kind: 'income'; of: AssetId }
  | { kind: 'expense'; of: AssetId | null }
  | { kind: 'external' };

// `amount` is the posting's value in `ccy` at the transaction's own prices. `qty` is units of the held asset, and 0
// on the accounts that hold nothing.
export interface Posting {
  day: Day;
  ccy: Ccy;
  account: Account;
  qty: number;
  amount: number;
}

// One asset, a group of assets, or the whole portfolio.
export type Scope = AssetId | readonly AssetId[] | null;

// Income and expenses stay inside the portfolio, so a dividend or a fee moves value without being new money. Seen
// from one asset, its own income and costs are inside and the cash they land in is not.
export function inside(scope: Scope, account: Account) {
  if (account.kind === 'external') {
    return false;
  }
  if (scope === null) {
    return true;
  }
  return typeof scope === 'string' ? account.of === scope : scope.some((id) => id === account.of);
}

function need(ok: boolean, t: Txn, what: string) {
  if (!ok) {
    throw new Error(`Entry ${t.id}: ${what}`);
  }
}

// The only code that makes postings. It refuses an entry that doesn't balance, so no ledger can hold one.
export function expand(t: Txn): Posting[] {
  const holding = (of: AssetId, qty: number, amount: number) => ({ account: { kind: 'holding', broker: t.broker, of }, qty, amount }) as const;
  const other = (account: Exclude<Account, { kind: 'holding' }>, amount: number) => ({ account, qty: 0, amount });
  const counter = (funding: 'cash' | 'external', ccy: Ccy, amount: number) =>
    funding === 'cash' ? holding(cashOf(ccy), amount, amount) : other({ kind: 'external' }, amount);

  // A leg can fall due later than the entry: a term deposit pays itself out on maturity.
  let legs: (Omit<Posting, 'day' | 'ccy'> & { day?: Day })[];
  switch (t.kind) {
    case 'buy':
    case 'sell': {
      need(t.qty > 0 && t.price >= 0 && t.fee >= 0, t, 'quantity must be positive, price and fee not negative');
      need(!t.asset.startsWith('CASH:'), t, 'currency changes hands through a conversion, not a buy or sell');
      const worth = t.qty * t.price;
      const sign = t.kind === 'buy' ? 1 : -1;
      legs = [
        holding(t.asset, sign * t.qty, sign * worth),
        other({ kind: 'expense', of: t.asset }, t.fee),
        counter(t.funding, t.ccy, -sign * worth - t.fee),
      ];
      break;
    }
    case 'deposit':
    case 'withdraw': {
      need(t.amount > 0, t, 'amount must be positive');
      const amount = t.kind === 'deposit' ? t.amount : -t.amount;
      legs = [holding(cashOf(t.ccy), amount, amount), other({ kind: 'external' }, -amount)];
      break;
    }
    case 'convert':
      need(t.sold > 0 && t.bought > 0 && t.from !== t.ccy, t, 'a conversion sells one currency for a positive amount of another');
      legs = [holding(cashOf(t.from), -t.sold, -t.bought), holding(cashOf(t.ccy), t.bought, t.bought)];
      break;
    case 'dividend':
    case 'interest':
      need(t.gross > 0 && t.tax >= 0 && t.tax <= t.gross, t, 'gross must be positive and tax between 0 and gross');
      legs = [
        other({ kind: 'income', of: t.asset }, -t.gross),
        other({ kind: 'expense', of: t.asset }, t.tax),
        holding(cashOf(t.ccy), t.gross - t.tax, t.gross - t.tax),
      ];
      break;
    case 'fee':
      need(t.amount > 0, t, 'amount must be positive');
      legs = [other({ kind: 'expense', of: t.asset }, t.amount), holding(cashOf(t.ccy), -t.amount, -t.amount)];
      break;
    case 'depositOpen': {
      need(t.amount > 0 && t.rate >= 0 && t.tax >= 0 && t.tax < 1 && t.matures > t.day, t, 'a deposit needs an amount, a rate, tax below 100% and a maturity after its start');
      const of = depositAsset(t).id;
      const gross = grossOf(t);
      const tax = gross * t.tax;
      const payout = t.amount + gross - tax;
      legs = [
        holding(of, 1, t.amount),
        counter(t.funding, t.ccy, -t.amount),
        { ...holding(of, -1, -t.amount), day: t.matures },
        { ...other({ kind: 'income', of }, -gross), day: t.matures },
        { ...other({ kind: 'expense', of }, tax), day: t.matures },
        { ...holding(cashOf(t.ccy), payout, payout), day: t.matures },
      ];
      break;
    }
  }

  const kept = legs.filter((p) => p.amount !== 0 || p.qty !== 0);
  const sum = kept.reduce((s, p) => s + p.amount, 0);
  const scale = kept.reduce((s, p) => s + Math.abs(p.amount), 1);
  need(kept.every((p) => Number.isFinite(p.amount) && Number.isFinite(p.qty)) && Math.abs(sum) <= 1e-9 * scale, t, `postings sum to ${sum}, not 0`);
  return kept.map((p) => ({ day: t.day, ...p, ccy: t.ccy }));
}
