import { benchmarkRows, chartOf, type Benchmark, type Portfolio } from './benchmarks.ts';
import { addDays, addMonths, inEach, msOfDay, type Asset, type AssetId, type Ccy, type Day, type Period, type Profile, type Txn } from './domain.ts';
import { expand, inside, type Posting, type Scope } from './ledger.ts';
import { converter, type FxSeries } from './money.ts';
import { shadow, yearlyReturn, type Flow } from './outpace.ts';
import { DUST, grownBy, positions, type Position, type Splits } from './positions.ts';
import { dayReturn } from './returns.ts';
import { at, FLAT, pricedDay, type Series } from './series.ts';
import type { Measured } from '../shared/view.ts';

export interface Market {
  prices: Map<AssetId, Series>;
  splits?: Splits;
  fx: FxSeries;
  cpi: Series;
  usCpi?: Series;
}

export function windowOf(period: Period, today: Day, txns: Txn[]): { t0: Day; t1: Day } {
  const first = txns.reduce<Day | null>((min, t) => (min === null || t.day < min ? t.day : min), null);
  const t0 = {
    d: () => addDays(today, -1),
    w: () => addDays(today, -7),
    m: () => addMonths(today, -1),
    ytd: () => `${Number(today.slice(0, 4)) - 1}-12-31` as Day,
    y: () => addMonths(today, -12),
    all: () => (first ? addDays(first, -1) : today),
  }[period]();
  return { t0, t1: today };
}

const all: Scope = { kind: 'all' };

type Posted = Posting & { entry: string };

// A report asks for the same quantities and values thousands of times over, so each is worked out once.
const remembered = <T>(work: (key: string) => T) => {
  const known = new Map<string, T>();
  return (key: string) => {
    if (!known.has(key)) {
      known.set(key, work(key));
    }
    return known.get(key)!;
  };
};

function holdingPostings(postings: Posted[]) {
  const byHolding = new Map<AssetId, Posted[]>();
  for (const p of postings) {
    if (p.account.kind === 'holding') {
      const list = byHolding.get(p.account.of) ?? [];
      list.push(p);
      byHolding.set(p.account.of, list);
    }
  }
  return byHolding;
}

// The money each day moved across a scope's boundary, entry by entry, so one entry's legs net before they count.
function dayMoves(postings: Posted[], amountOf: (p: Posted) => number) {
  const entries = new Map<string, { day: Day; net: number; fees: number }>();
  for (const p of postings) {
    const amount = amountOf(p);
    const entry = entries.get(`${p.entry}|${p.day}`) ?? { day: p.day, net: 0, fees: 0 };
    entry.net += amount;
    entry.fees += p.account.kind === 'expense' ? amount : 0;
    entries.set(`${p.entry}|${p.day}`, entry);
  }
  const days = new Map<Day, { cameIn: number; wentOut: number; fees: number }>();
  for (const { day, net, fees } of entries.values()) {
    const total = days.get(day) ?? { cameIn: 0, wentOut: 0, fees: 0 };
    total.cameIn += Math.max(net, 0);
    total.wentOut += Math.max(-net, 0);
    total.fees += net > 0 ? fees : 0;
    days.set(day, total);
  }
  return new Map([...days].filter(([, m]) => m.cameIn > 0 || m.wentOut > 0));
}

const inForAYear = (flows: Flow[], t1: Day) => {
  const added = flows.filter((f) => f.amount > 0);
  const money = added.reduce((sum, f) => sum + f.amount, 0);
  const years = added.reduce((sum, f) => sum + (f.amount * (msOfDay(t1) - msOfDay(f.day))) / (365 * 86_400_000), 0);
  return money > 0 && years / money >= 1;
};

type Book = ReturnType<typeof openBook>;

function openBook(assets: Asset[], txns: Txn[], market: Market, period: Period, today: Day, { home, display }: Profile) {
  const { t0, t1 } = windowOf(period, today, txns);
  const convert = converter(market.fx, home);
  // A holding with no price at all stays out of everything, the money that bought it included, or it reads as a loss.
  const priced = (id: AssetId) => (market.prices.get(id)?.points[0]?.day ?? '9999') <= t1;
  const counted = txns.filter((t) => !('asset' in t) || !t.asset || priced(t.asset));
  const postings = counted.flatMap((t) => expand(t).map((p) => ({ ...p, entry: t.id })));
  const inWindow = postings.filter((p) => p.day > t0 && p.day <= t1);
  // Before a price history starts, as with a fund older than TEFAS's five years, its first price is the best known.
  const quote = (a: Asset, day: Day) => {
    const s = market.prices.get(a.id)!;
    return at(s, day < s.points[0].day ? s.points[0].day : day);
  };
  // A stock can be held before any price arrives. It stays out of the totals, and the view says so.
  const hasPrice = (a: Asset) => priced(a.id);

  // A yardstick that starts after the first thing it would be compared with can't measure it. Its column stays empty
  // rather than failing the whole view.
  const firstMoney = txns.reduce((min, t) => (t.day < min ? t.day : min), t1);
  const firstDay = t0 > firstMoney ? t0 : firstMoney;
  // A yearly rate from less than a year of history would be a guess at the rest of it.
  const reaches = (s: Series | undefined): s is Series => s !== undefined && s.points.length > (s.mode === 'cpi' ? 1 : 0) && s.points[0].day <= firstDay;

  const byHolding = holdingPostings(postings);
  const qtyOnDay = remembered((key) => {
    const [id, day] = key.split('|') as [AssetId, Day];
    // A split counts from the first price after it. New York opens hours after Istanbul's day starts, and doubling the
    // shares against the old price would double the value until then.
    const prices = market.prices.get(id);
    const basis = prices ? pricedDay(prices, day) : day;
    const splits = market.splits?.get(id);
    return (byHolding.get(id) ?? []).reduce((q, p) => (p.day <= day ? q + (p.qty * grownBy(splits, p.day, basis)) / grownBy(splits, basis, p.day) : q), 0);
  });
  const qtyOn = (id: AssetId, day: Day) => qtyOnDay(`${id}|${day}`);

  const valueOnDay = remembered((key) => {
    const [scopeId, day, ccy] = key.split('|') as [string, Day, Ccy];
    return assets.reduce((sum, a) => {
      if (scopeId !== '' && scopeId !== a.id) {
        return sum;
      }
      const q = qtyOn(a.id, day);
      return Math.abs(q) < DUST || !hasPrice(a) ? sum : sum + convert(q * quote(a, day).bid, a.quote, ccy, day);
    }, 0);
  });
  const valueOf = (scope: Scope, day: Day, ccy: Ccy) => valueOnDay(`${scope.kind === 'asset' ? scope.id : ''}|${day}|${ccy}`);

  // The value at both ends and the money that crossed the scope's boundary between them, in one currency,
  // against one series.
  const flowsOnKey = remembered((key) => {
    const [id, ccy] = key.split('|');
    const scope: Scope = id === '' ? { kind: 'all' } : { kind: 'asset', id: id as AssetId };
    return inWindow.filter((p) => inside(scope, p.account)).map((p) => ({ day: p.day, amount: convert(p.amount, p.ccy, ccy, p.day) }));
  });
  const movesOnKey = remembered((key) => {
    const [id, ccy] = key.split('|');
    const scope: Scope = id === '' ? { kind: 'all' } : { kind: 'asset', id: id as AssetId };
    return dayMoves(inWindow.filter((p) => inside(scope, p.account)), (p) => convert(p.amount, p.ccy, ccy, p.day));
  });
  const movesOf = (scope: Scope, ccy: Ccy) => movesOnKey(`${scope.kind === 'asset' ? scope.id : ''}|${ccy}`);
  const flowsOf = (scope: Scope, ccy: Ccy): Flow[] => flowsOnKey(`${scope.kind === 'asset' ? scope.id : ''}|${ccy}`);

  const holdingsFromValuedAt = remembered((key) => {
    const [scopeId, from, to, ccy] = key.split('|') as [string, Day, Day, Ccy];
    return assets.reduce((sum, a) => {
      const q = scopeId === '' || scopeId === a.id ? qtyOn(a.id, from) : 0;
      if (q < DUST || !hasPrice(a)) {
        return sum;
      }
      const k = grownBy(market.splits?.get(a.id), pricedDay(market.prices.get(a.id)!, from), pricedDay(market.prices.get(a.id)!, to));
      return sum + convert(q * k * quote(a, to).bid, a.quote, ccy, to);
    }, 0);
  });

  const cash = assets.filter((a) => a.market === 'CASH');
  const depositsNotEnteredOn = (day: Day, ccy: Ccy) => cash.reduce((sum, a) => sum + convert(Math.max(-qtyOn(a.id, day), 0), a.quote, ccy, day), 0);
  const cashDays = [...new Set(inWindow.filter((p) => p.account.kind === 'holding' && p.account.of.startsWith('CASH:')).map((p) => p.day))];

  const held = period === 'all' ? positions(assets, counted, convert, [...new Set([home, 'USD', ...display])], market.splits, t1) : new Map<AssetId, Position>();

  const yearLong = inForAYear(flowsOf(all, home), t1);
  return { period, t0, t1, firstDay, home, display, assets, market, convert, priced, reaches, quote, hasPrice, qtyOn, valueOf, flowsOf, movesOf, holdingsFromValuedAt, depositsNotEnteredOn, cashDays, held, yearLong };
}

function against({ t0, t1, valueOf, flowsOf }: Book, scope: Scope, ccy: Ccy, s: Series) {
  const worth = shadow(flowsOf(scope, ccy), valueOf(scope, t0, ccy), t0, t1, s);
  return { worth, gain: valueOf(scope, t1, ccy) - worth };
}

function mostAtWork({ flowsOf, cashDays, depositsNotEnteredOn }: Book, ccy: Ccy) {
  const flows = [...flowsOf(all, ccy)].sort((a, b) => (a.day < b.day ? -1 : 1));
  const days = [...new Set([...flows.map((f) => f.day), ...cashDays])].sort();
  return days.reduce((most, day) => Math.max(most, flows.reduce((sum, f) => (f.day <= day ? sum + f.amount : sum), 0) + depositsNotEnteredOn(day, ccy)), 0);
}

function gainOnMostAtWork(book: Book, gain: number, worth: number, ccy: Ccy) {
  const most = mostAtWork(book, ccy);
  const moneyIn = book.flowsOf(all, ccy).reduce((sum, f) => sum + f.amount, 0);
  const mostGrownByYardstick = most + worth - moneyIn;
  return most > 0 ? Math.max(gain / mostGrownByYardstick, -1) : null;
}

function timeWeighted({ t0, t1, valueOf, movesOf, holdingsFromValuedAt, depositsNotEnteredOn, cashDays }: Book, scope: Scope, ccy: Ccy, s: Series) {
  const moves = movesOf(scope, ccy);
  const owed = (day: Day) => (scope.kind === 'all' ? depositsNotEnteredOn(day, ccy) : 0);
  const at0 = (day: Day) => valueOf(scope, day, ccy) + owed(day);
  const debtDays = scope.kind === 'all' ? cashDays.filter((day) => owed(day) !== owed(addDays(day, -1))) : [];
  const moved = new Set([...moves.keys(), ...debtDays]);
  const marks = [...new Set([t0, ...[...moved].flatMap((day) => [addDays(day, -1), day]), t1])].filter((day) => day >= t0).sort();
  let grown: number | null = null;
  for (const [i, day] of marks.entries()) {
    if (i === 0) {
      continue;
    }
    const before = marks[i - 1];
    const { cameIn, wentOut, fees } = moves.get(day) ?? { cameIn: 0, wentOut: 0, fees: 0 };
    const newDebt = moved.has(day) ? owed(day) - owed(before) : 0;
    const start = at0(before);
    const money = {
      start,
      closing: at0(day),
      cameIn: Math.max(cameIn + newDebt, 0),
      wentOut: wentOut + Math.max(-cameIn - newDebt, 0),
      fees,
    };
    const firstMoney = start <= 0;
    const nothingToMeasure = money.cameIn <= DUST || money.closing + money.wentOut <= DUST;
    if (firstMoney && nothingToMeasure) {
      continue;
    }
    const carried = money.cameIn > 0 ? holdingsFromValuedAt(`${scope.kind === 'asset' ? scope.id : ''}|${before}|${day}|${ccy}`) : start;
    const yardstick = firstMoney ? 1 : at(s, day).bid / at(s, before).bid;
    grown = (grown ?? 1) * (dayReturn({ ...money, carried }) / yardstick);
  }
  return grown === null ? null : grown - 1;
}

// Since purchase, a holding is what brokers show: the open lots against what they cost. In other periods, and for
// cash, which has no lots, it is what the holding did over the window.
function sinceBought({ t1, held, valueOf }: Book, id: AssetId, ccy: Ccy, s: Series) {
  const lots = held.get(id)?.lots ?? [];
  const cost = lots.reduce((sum, lot) => sum + lot.qty * lot.shown[ccy] * (at(s, t1).bid / at(s, lot.day).bid), 0);
  return cost > 0 ? valueOf({ kind: 'asset', id }, t1, ccy) / cost - 1 : null;
}

// As a yearly rate: each open lot is money that went in on its day. Under a year it would be a guess.
function lotsPerYear({ t1, held, valueOf }: Book, id: AssetId, ccy: Ccy, s: Series) {
  const flows = (held.get(id)?.lots ?? []).map((lot) => ({ day: lot.day, amount: lot.qty * lot.shown[ccy] }));
  return inForAYear(flows, t1) ? yearlyReturn(flows, valueOf({ kind: 'asset', id }, t1, ccy), t1, s) : null;
}

// Over a window, cash does what its currency did. Chaining it fails: a balance that keeps passing through zero
// has nothing to compound.
function currencyMove({ t0, t1, assets, convert }: Book, id: AssetId, ccy: Ccy, s: Series) {
  if (s.points[0].day > t0) {
    return null;
  }
  const quote = assets.find((a) => a.id === id)!.quote;
  return (convert(1, quote, ccy, t1) * at(s, t0).bid) / (convert(1, quote, ccy, t0) * at(s, t1).bid) - 1;
}

function windowReturn(book: Book, id: AssetId, ccy: Ccy, s: Series) {
  if (book.period === 'all') {
    return null;
  }
  return id.startsWith('CASH:') ? currencyMove(book, id, ccy, s) : timeWeighted(book, { kind: 'asset', id }, ccy, s);
}

function returnsOf(book: Book, scope: Scope) {
  const { period, t1, home, market, yearLong, reaches, valueOf, flowsOf } = book;
  const measure = (ccy: Ccy, s: Series): Measured => {
    const { gain, worth } = against(book, scope, ccy, s);
    if (scope.kind === 'asset') {
      const ret = sinceBought(book, scope.id, ccy, s) ?? windowReturn(book, scope.id, ccy, s);
      return period === 'all' ? { gain, ret, perYear: lotsPerYear(book, scope.id, ccy, s) } : { gain, ret };
    }
    const chained = { gain, ret: timeWeighted(book, scope, ccy, s) };
    if (period !== 'all') {
      return chained;
    }
    if (yearLong) {
      return { ...chained, perYear: yearlyReturn(flowsOf(scope, ccy), valueOf(scope, t1, ccy), t1, s) };
    }
    return { gain, ret: gainOnMostAtWork(book, gain, worth, ccy) };
  };
  const afterInflation = (ccy: Ccy, s: Series | undefined) => (reaches(s) ? { ...measure(ccy, s), estimated: at(s, t1).estimated } : { ret: null, gain: 0, estimated: true });
  return { home: measure(home, FLAT), usd: measure('USD', FLAT), real: afterInflation(home, market.cpi), realUsd: afterInflation('USD', market.usCpi) };
}

const unpricedSymbols = (txns: Txn[], priced: (id: AssetId) => boolean) =>
  [...new Set(txns.flatMap((t) => ('asset' in t && t.asset && !priced(t.asset) ? [t.asset] : [])))]
    .filter((id) => Math.abs(txns.filter((t) => 'asset' in t && t.asset === id).flatMap(expand).reduce((q, p) => (p.account.kind === 'holding' && p.account.of === id ? q + p.qty : q), 0)) >= DUST)
    .map((id) => id.split(':')[1]);

export function buildReport(assets: Asset[], txns: Txn[], market: Market, benchmarks: Benchmark[], period: Period, today: Day, profile: Profile) {
  const book = openBook(assets, txns, market, period, today, profile);
  const { t0, t1, firstDay, home, display, yearLong, convert, reaches, quote, hasPrice, qtyOn, valueOf, flowsOf } = book;
  const portfolio: Portfolio = {
    period,
    t0,
    t1,
    firstDay,
    display,
    yearLong,
    convert,
    reaches,
    valueOn: (day, ccy) => valueOf(all, day, ccy),
    flowsIn: (ccy) => flowsOf(all, ccy),
  };

  // Negative cash stays on the list: it means a deposit is missing, and hiding it would inflate the returns.
  const holdings = assets
    .filter((a) => Math.abs(qtyOn(a.id, t1)) >= DUST && hasPrice(a))
    .map((a) => {
      const qty = qtyOn(a.id, t1);
      const { bid, ask } = quote(a, t1);
      return {
        assetId: a.id,
        names: a.names,
        qty,
        bid,
        ask,
        value: inEach(display, (c) => convert(qty * bid, a.quote, c, t1)),
        returns: returnsOf(book, { kind: 'asset', id: a.id }),
      };
    });

  const moved = assets
    .filter((a) => hasPrice(a) && (qtyOn(a.id, t0) !== 0 || qtyOn(a.id, t1) !== 0 || flowsOf({ kind: 'asset', id: a.id }, home).length > 0))
    .map((a) => ({ assetId: a.id, gain: inEach(display, (c) => against(book, { kind: 'asset', id: a.id }, c, FLAT).gain) }));

  return {
    period,
    t0,
    t1,
    chart: chartOf(portfolio, benchmarks),
    value: inEach(display, (c) => valueOf(all, t1, c)),
    returns: returnsOf(book, all),
    benchmarks: benchmarkRows(portfolio, benchmarks),
    holdings,
    moved,
    unpriced: unpricedSymbols(txns, book.priced),
  };
}
