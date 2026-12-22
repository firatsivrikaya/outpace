import type { Ledger, MarketDb } from './db.ts';
import { BALANCE, BUILT_IN_ASSETS, addMonths, CREATED_ON_USE, cashOf, parseAssetId, parseCcy, parseDay, parseTxn, todayIn, type AssetId, type Day, type Txn } from './domain.ts';
import { asList, asObject, asText } from './feeds/feed.ts';
import { expand } from './ledger.ts';
import { DUST, exactQty, grownBy } from './positions.ts';
import { fundSeries, priceEditsOf, splitsFor } from './pricing.ts';
import { DEFAULT_LIMITS } from './risks.ts';
import { at } from './series.ts';
import { CLASSES, type ClassId, type Limits, type Order, type Targets } from '../shared/view.ts';

export const entriesOf = (ledger: Ledger) => [...ledger.transactions()].reverse();

// Anything a source prices can take the user's own price for a day. Cash and term deposits have no price to give.
const pricedOf = (body: Record<string, unknown>) => {
  const asset = parseAssetId(String(body.asset));
  const day = parseDay(String(body.day));
  checkDay(day);
  if (asset.startsWith('CASH:') || asset.startsWith('DEPOSIT:')) {
    throw new Error('Cash and deposits have no price to set');
  }
  return { asset, day };
};

export function setPrice(ledger: Ledger, body: Record<string, unknown>) {
  const { asset, day } = pricedOf(body);
  const { price } = body;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    throw new Error('A price is above zero');
  }
  const edits = priceEditsOf(ledger);
  ledger.setPref('prices', { ...edits, [asset]: { ...edits[asset], [day]: price } });
}

export function clearPrice(ledger: Ledger, body: Record<string, unknown>) {
  const { asset, day } = pricedOf(body);
  const edits = priceEditsOf(ledger);
  const days = { ...edits[asset] };
  delete days[day];
  ledger.setPref('prices', { ...edits, [asset]: days });
}

// Units held at the end of a day, grown through any splits.
export function heldOn(market: MarketDb, txns: Txn[], asset: AssetId, day: Day) {
  const [m, symbol] = asset.split(':');
  const splits = splitsFor(market, m, symbol);
  return exactQty(
    txns.flatMap(expand).reduce((q, p) => (p.day <= day && p.account.kind === 'holding' && p.account.of === asset ? q + p.qty * grownBy(splits, p.day, day) : q), 0),
  );
}

// The most a sale on a day can be: what was held then, less what sales after it still need. An entry being edited is
// left out by its id.
export function sellableOn(market: MarketDb, txns: Txn[], asset: AssetId, day: Day, without: string | null = null) {
  const [m, symbol] = asset.split(':');
  const splits = splitsFor(market, m, symbol);
  const others = txns.filter((t) => t.id !== without);
  const later = others.flatMap((t) => (t.kind === 'sell' && t.asset === asset && t.day > day ? [t.day] : []));
  return Math.max(0, exactQty(Math.min(...[day, ...later].map((d) => heldOn(market, others, asset, d) / grownBy(splits, day, d)))));
}

const OLDEST = '2005-01-01';

// No rates or inflation reach further back, and nothing can have happened after today.
function checkDay(day: Day) {
  if (day < OLDEST || day > todayIn()) {
    throw new Error(`A date has to be between ${OLDEST} and today`);
  }
}

// Every sale in the history must still have had something to sell. Debts of cash are allowed: they mean a deposit
// hasn't been entered yet.
function checkHoldings(market: MarketDb, txns: Txn[], assets: (string | null | undefined)[]) {
  for (const asset of new Set(assets)) {
    if (!asset || asset.startsWith('CASH:')) {
      continue;
    }
    for (const sale of txns.filter((x) => x.kind === 'sell' && x.asset === asset)) {
      if (heldOn(market, txns, asset as AssetId, sale.day) < -DUST) {
        throw new Error(`That would leave too little ${asset.split(':')[1]} for what you sold on ${sale.day}`);
      }
    }
  }
}

const assetOf = (t: Txn) => ('asset' in t ? t.asset : null);

// What every new entry must satisfy, against the history without it. Nothing is written here.
function checkEntry(market: MarketDb, t: Txn, others: Txn[]) {
  expand(t);
  checkDay(t.day);
  if (t.kind === 'depositOpen' && t.matures > addMonths(t.day, 120)) {
    throw new Error('A deposit can run for ten years at most');
  }
  const asset = assetOf(t);
  if (asset && !isKnown(market, asset) && !CREATED_ON_USE.includes(asset.split(':')[0])) {
    throw new Error(`Unknown asset ${asset}`);
  }
  if (t.kind === 'sell') {
    const held = heldOn(market, others, t.asset, t.day);
    if (t.qty > held + DUST) {
      throw new Error(`You held ${Number(held.toFixed(6))} ${t.asset.split(':')[1]} on that day, so you can't sell ${t.qty}`);
    }
  }
  checkHoldings(market, [...others, t], [asset]);
}

const isKnown = (market: MarketDb, id: AssetId) => BUILT_IN_ASSETS.some((a) => a.id === id) || market.asset(id) !== null;

// There is no list of TEFAS or BIST codes to check against, so the price feed finds out whether a code is real.
function ensureAsset(market: MarketDb, t: Txn) {
  const asset = assetOf(t);
  if (asset && !isKnown(market, asset)) {
    const [m, symbol] = asset.split(':');
    market.putAsset({ id: asset, market: m, symbol, quote: 'TRY', unit: 'share', names: { en: symbol, tr: symbol }, priceSeries: asset });
  }
}

export function addEntry(market: MarketDb, ledger: Ledger, body: Record<string, unknown>, id: string) {
  const t = parseTxn({ ...body, id, broker: 'manual' });
  checkEntry(market, t, ledger.transactions());
  ensureAsset(market, t);
  ledger.record(t);
  return t;
}

// An edit supersedes the entry, so it keeps its broker and the old version stays in the file.
export function editEntry(market: MarketDb, ledger: Ledger, oldId: string, body: Record<string, unknown>, id: string) {
  const txns = ledger.transactions();
  const old = txns.find((x) => x.id === oldId);
  if (!old) {
    throw new Error('That entry no longer exists. Reload the page to see the list as it is now.');
  }
  const t = parseTxn({ ...body, id, broker: old.broker });
  const others = txns.filter((x) => x.id !== oldId);
  checkEntry(market, t, others);
  checkHoldings(market, [...others, t], [assetOf(old)]);
  ensureAsset(market, t);
  ledger.record(t, oldId);
  return t;
}

export function removeEntry(market: MarketDb, ledger: Ledger, id: string) {
  const txns = ledger.transactions();
  const old = txns.find((x) => x.id === id);
  if (!old) {
    throw new Error('That entry no longer exists. Reload the page to see the list as it is now.');
  }
  checkHoldings(market, txns.filter((x) => x.id !== id), [assetOf(old)]);
  ledger.remove(id);
}

// The ledger may have changed since the entry was removed, so it has to fit as a new one would.
export function restoreEntry(market: MarketDb, ledger: Ledger, id: string) {
  const t = ledger.removed(id);
  if (!t) {
    throw new Error('That entry no longer exists. Reload the page to see the list as it is now.');
  }
  checkEntry(market, t, ledger.transactions());
  ledger.restore(id);
}

function parseLimits(raw: unknown): Limits {
  const { holding, cls, currency } = asObject(raw, 'Limits');
  const fine = (v: unknown): v is number => typeof v === 'number' && v > 0 && v <= 1;
  if (!fine(holding) || !fine(cls) || !fine(currency)) {
    throw new Error('A limit is between 1 and 100');
  }
  return { holding, cls, currency };
}

export const limitsOf = (ledger: Ledger) => ledger.pref('limits', parseLimits, DEFAULT_LIMITS);

export function setLimits(ledger: Ledger, body: Record<string, unknown>) {
  ledger.setPref('limits', parseLimits(body));
}

const isClass = (cls: string): cls is ClassId => (CLASSES as string[]).includes(cls);

function parseTargets(raw: unknown): Targets {
  const chosen: Targets = {};
  for (const [cls, v] of Object.entries(asObject(raw, 'Targets'))) {
    if (!isClass(cls) || typeof v !== 'number' || !(v >= 0 && v <= 1)) {
      throw new Error('A target is a class and a share between 0 and 100');
    }
    if (v > 0) {
      chosen[cls] = v;
    }
  }
  const shares = Object.values(chosen);
  if (shares.length > 0 && Math.abs(shares.reduce((sum, v) => sum + v, 0) - 1) > 1e-6) {
    throw new Error('Targets must add up to 100');
  }
  return chosen;
}

export const targetsOf = (ledger: Ledger) => ledger.pref('targets', parseTargets, {});

export function setTargets(ledger: Ledger, body: Record<string, unknown>) {
  ledger.setPref('targets', parseTargets(body));
}

const UI_KEYS = ['lang', 'theme', 'period', 'show', 'figure', 'ccy'];

const parseUi = (raw: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(asObject(raw, 'Screen choices')).flatMap(([k, v]) => (UI_KEYS.includes(k) && typeof v === 'string' && v.length <= 8 ? [[k, v]] : [])));

export const uiOf = (ledger: Ledger) => ledger.pref('ui', parseUi, {});

export function setUi(ledger: Ledger, body: Record<string, unknown>) {
  ledger.setPref('ui', { ...uiOf(ledger), ...parseUi(body) });
}

function parseOrder(raw: unknown): Order {
  const { classes, holdings, sections, folded } = asObject(raw, 'An order');
  const ids = (v: unknown) => asList(v, 'An order').map((x) => asText(x, 'An order\'s id'));
  // An order saved before the investments page had its own has neither of the last two.
  const later = (v: unknown) => (v === undefined ? [] : ids(v));
  return { classes: ids(classes), holdings: ids(holdings), sections: later(sections), folded: later(folded) };
}

export const orderOf = (ledger: Ledger) => ledger.pref('order', parseOrder, { classes: [], holdings: [], sections: [], folded: [] });

export function setOrder(ledger: Ledger, body: unknown) {
  ledger.setPref('order', parseOrder(body));
}

// "I have this much": the difference from the ledger becomes money in or out on that day, never a gain or loss. A
// fund works the same way, for money that sits in one until it's spent, at the day's price.
export function setBalance(market: MarketDb, ledger: Ledger, body: Record<string, unknown>, id: string) {
  const day = parseDay(String(body.day));
  checkDay(day);
  const target = body.units ?? body.amount;
  if (typeof target !== 'number' || !Number.isFinite(target) || target < 0) {
    throw new Error('A balance is zero or more');
  }
  const txns = ledger.transactions();
  const record = (fields: Record<string, unknown>) => {
    const t = parseTxn({ id, day, broker: BALANCE, ...fields });
    checkEntry(market, t, txns);
    ensureAsset(market, t);
    ledger.record(t);
    return t;
  };
  if (typeof body.asset === 'string') {
    const asset = parseAssetId(body.asset);
    if (!asset.startsWith('TEFAS:')) {
      throw new Error('Only funds and cash take a balance');
    }
    const { bid: price } = at(fundSeries(market, ledger, asset), day);
    const difference = (body.units === undefined ? target / price : target) - heldOn(market, txns, asset, day);
    if (Math.abs(difference * price) < 0.005) {
      return null;
    }
    return record({ kind: difference > 0 ? 'buy' : 'sell', ccy: 'TRY', asset, qty: Math.abs(difference), price, fee: 0, funding: 'external' });
  }
  const ccy = parseCcy(String(body.ccy));
  const difference = target - heldOn(market, txns, cashOf(ccy), day);
  if (Math.abs(difference) < 0.005) {
    return null;
  }
  return record({ kind: difference > 0 ? 'deposit' : 'withdraw', ccy, amount: Math.abs(difference) });
}
