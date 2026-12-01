import { BALANCE, inEach, type Asset, type AssetId, type Ccy, type Day, type Txn } from './domain.ts';
import { depositAsset, expand } from './ledger.ts';
import type { Convert } from './money.ts';
import { pricedDay, type Point, type Series } from './series.ts';
import type { Money, SaleView, TradeView } from '../shared/view.ts';

// Fractional shares add up to a little float noise.
export const DUST = 1e-6;

// Below this, what a sale leaves is float dust from fractional shares.
const LOT_DUST = 1e-9;

// Brokers state quantities to 9 decimals, and adding them as floats leaves noise such as 13 - 1e-15. A quantity
// Outpace reports is rounded to that step. The maths keeps full precision, since cash, deposits and split shares
// carry more digits.
export const exactQty = (qty: number) => Math.round(qty * 1e9) / 1e9 + 0;

const FOREVER = '9999-12-31' as Day;

// New shares per old on each ex-date. Entries keep the quantities traded and prices stay raw, so the holding
// grows here on the day the price drops.
export type Splits = Map<AssetId, readonly Point[]>;
export const grownBy = (splits: readonly Point[] | undefined, from: Day, to: Day) =>
  (splits ?? []).reduce((k, s) => (s.day > from && s.day <= to ? k * s.bid : k), 1);
export const grownBetween = (splits: readonly Point[] | undefined, from: Day, to: Day) => grownBy(splits, from, to) / grownBy(splits, to, from);

// A split counts from the first price after it. New York opens hours after Istanbul's day starts, and doubling the
// shares against the old price would double the value until then.
export const splitBasis = (prices: Series | undefined, day: Day) => (prices ? pricedDay(prices, day) : day);

// Shares still held from one buy. Costs are per share, without fees, as brokers show them.
export interface Lot {
  tradeId?: string;
  qty: number;
  day: Day;
  cost: number;
  shown: Money;
}

export interface Position {
  trades: TradeView[];
  sales: SaleView[];
  lots: Lot[];
  costBasis: Money;
  avgCost: { amount: number; ccy: Ccy };
  firstBought: Day | null;
}

interface Open {
  quote: Ccy;
  trades: TradeView[];
  lots: Lot[];
  sales: SaleView[];
  openedOn: Day | null;
  firstTraded: Day | null;
}

interface Terms {
  convert: Convert;
  display: Ccy[];
  splits: Splits;
  basis: (id: AssetId) => Day;
  shown: (amount: number, ccy: Ccy, day: Day) => Money;
}

type Trade = Extract<Txn, { kind: 'buy' | 'sell' }>;

const nothingOpen = (quote: Ccy): Open => ({ quote, trades: [], lots: [], sales: [], openedOn: null, firstTraded: null });
const buysFirst = (a: Txn, b: Txn) => (a.day === b.day ? Number(b.kind === 'buy') - Number(a.kind === 'buy') : 0);

function takeOldest(lots: Lot[], qty: number, grown: (lot: Lot) => number = () => 1, taken: (lot: Lot, units: number) => void = () => {}) {
  let left = qty;
  while (left > LOT_DUST && lots.length > 0) {
    const lot = lots[0];
    const k = grown(lot);
    const take = Math.min(left, lot.qty * k);
    taken(lot, take / k);
    lot.qty -= take / k;
    left -= take;
    if (lot.qty <= LOT_DUST) {
      lots.shift();
    }
  }
  return left;
}

function applyTrade(t: Trade, p: Open, { convert, display, splits, shown }: Terms) {
  const worth = t.qty * t.price;
  p.firstTraded ??= t.day;
  if (t.kind === 'buy') {
    p.openedOn ??= t.day;
    p.lots.push({ tradeId: t.id, qty: t.qty, day: t.day, cost: convert(t.price, t.ccy, p.quote, t.day), shown: shown(t.price, t.ccy, t.day) });
  } else {
    const cost = inEach(display, () => 0);
    takeOldest(p.lots, t.qty, (lot) => grownBy(splits.get(t.asset), lot.day, t.day), (lot, units) => {
      for (const c of display) {
        cost[c] += units * lot.shown[c];
      }
    });
    if (p.lots.length === 0) {
      p.openedOn = null;
    }
    if (t.broker !== BALANCE) {
      const proceeds = shown(worth, t.ccy, t.day);
      p.sales.push({ tradeId: t.id, day: t.day, qty: t.qty, price: shown(t.price, t.ccy, t.day), proceeds, cost, gain: inEach(display, (c) => proceeds[c] - cost[c]) });
    }
  }
  p.trades.push({
    id: t.id,
    day: t.day,
    kind: t.kind,
    qty: t.qty,
    price: t.price,
    ccy: t.ccy,
    amount: shown(worth, t.ccy, t.day),
    heldAfter: exactQty(p.lots.reduce((sum, lot) => sum + lot.qty * grownBy(splits.get(t.asset), lot.day, t.day), 0)),
    ...(t.broker === BALANCE ? { fromBalance: true } : {}),
  });
}

// Cash has no trades of its own but keeps lots the same way: whatever came in, at the rate it came in at. A day's
// arrivals go first, as with buys.
function applyCash(open: Map<AssetId, Open>, txns: Txn[], until: Day, { shown }: Terms) {
  const cash = txns
    .flatMap((t) => expand(t).flatMap((p) => (p.account.kind === 'holding' && p.account.of.startsWith('CASH:') && p.day <= until && p.qty !== 0 ? [{ ...p, id: p.account.of, earned: t.kind === 'interest' }] : [])))
    .sort((a, b) => (a.day === b.day ? Math.sign(b.qty) - Math.sign(a.qty) : a.day < b.day ? -1 : 1));
  // A balance can dip below zero, and the next arrival fills that hole before it becomes a lot.
  const overdrawn = new Map<AssetId, number>();
  for (const p of cash) {
    const { id } = p;
    const held = open.get(id) ?? nothingOpen(p.ccy);
    if (p.qty > 0) {
      const filled = Math.min(p.qty, overdrawn.get(id) ?? 0);
      overdrawn.set(id, (overdrawn.get(id) ?? 0) - filled);
      // Interest cost nothing, so what it adds shows as a return.
      const unit = p.earned ? 0 : p.amount / p.qty;
      if (p.qty - filled > LOT_DUST) {
        held.lots.push({ qty: p.qty - filled, day: p.day, cost: unit, shown: shown(unit, p.ccy, p.day) });
      }
    } else {
      const left = takeOldest(held.lots, -p.qty);
      if (left > LOT_DUST) {
        overdrawn.set(id, (overdrawn.get(id) ?? 0) + left);
      }
    }
    open.set(id, held);
  }
}

function positionOf(id: AssetId, p: Open, { display, splits, basis }: Terms): Position {
  const firstBought = p.openedOn ?? p.lots[0]?.day ?? p.firstTraded;
  const lots = p.lots.map((lot) => {
    const k = grownBetween(splits.get(id), lot.day, basis(id));
    return { ...lot, qty: lot.qty * k, cost: lot.cost / k, shown: inEach(display, (c) => lot.shown[c] / k) };
  });
  const qty = lots.reduce((sum, lot) => sum + lot.qty, 0);
  return {
    trades: p.trades,
    sales: p.sales,
    lots,
    costBasis: inEach(display, (c) => lots.reduce((sum, lot) => sum + lot.qty * lot.shown[c], 0)),
    avgCost: { amount: qty > 0 ? lots.reduce((sum, lot) => sum + lot.qty * lot.cost, 0) / qty : 0, ccy: p.quote },
    firstBought,
  };
}

// Each asset's buys and sells, and the lots still open: first in, first out, as US brokers count them. Entries only
// have a day, and lots leave oldest first, so a day's buys going before its sells gives the same lots.
export function positions(assets: Asset[], txns: Txn[], convert: Convert, display: Ccy[], splits: Splits = new Map(), until: Day = FOREVER, basis: (id: AssetId) => Day = () => FOREVER) {
  const quoteOf = new Map(assets.map((a) => [a.id, a.quote]));
  const terms: Terms = { convert, display, splits, basis, shown: (amount, ccy, day) => inEach(display, (c) => convert(amount, ccy, c, day)) };
  const open = new Map<AssetId, Open>();
  for (const t of txns.filter((x) => x.day <= until).sort(buysFirst)) {
    if (t.kind === 'depositOpen') {
      const lots = t.matures <= until ? [] : [{ qty: 1, day: t.day, cost: t.amount, shown: terms.shown(t.amount, t.ccy, t.day) }];
      open.set(depositAsset(t).id, { ...nothingOpen(t.ccy), lots });
    } else if (t.kind === 'buy' || t.kind === 'sell') {
      const p = open.get(t.asset) ?? nothingOpen(quoteOf.get(t.asset) ?? t.ccy);
      applyTrade(t, p, terms);
      open.set(t.asset, p);
    }
  }
  applyCash(open, txns, until, terms);
  return new Map([...open].map(([id, p]): [AssetId, Position] => [id, positionOf(id, p, terms)]));
}
