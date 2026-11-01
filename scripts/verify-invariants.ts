// Checks Outpace's money invariants on the real code, with made-up data only. No prover runs on this TypeScript, so
// each check runs server code on generated histories and on small exhaustive sets. See
// .claude/skills/verify-money-invariants/SKILL.md.
//
//   node scripts/verify-invariants.ts [--runs 1500] [--seed 20261101] [--only R1,L1] [--json]
//
// Exit 0: every check passes, or fails only as a known finding. Exit 1: anything else.
import type { Benchmark } from '../server/benchmarks.ts';
import { CASH_ASSETS, addDays, cashOf, type Asset, type AssetId, type Ccy, type Day, type Period, type Profile, type Txn } from '../server/domain.ts';
import { accrual, depositAsset, expand } from '../server/ledger.ts';
import { converter, type FxSeries } from '../server/money.ts';
import { shadow, yearlyReturn, type Flow } from '../server/outpace.ts';
import { DUST, grownBy, positions } from '../server/positions.ts';
import { buildReport, type Market } from '../server/report.ts';
import { FLAT, at, pricedDay, series, type Point, type Series } from '../server/series.ts';

const flag = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const RUNS = Number(flag('runs') ?? 1500);
const SEED = Number(flag('seed') ?? 20261101);
const ONLY = flag('only')?.split(',');
const DEPTH = Number(flag('depth') ?? 3);
const JSON_OUT = process.argv.includes('--json');

const PERIODS: Period[] = ['d', 'w', 'm', 'ytd', 'y', 'all'];
const PROFILE: Profile = { home: 'TRY', display: ['TRY', 'USD'] };
const START = '2024-01-01' as Day;
const SPAN = 800;
const TODAY = addDays(START, SPAN);
const FOREVER = '9999-12-31' as Day;

class Rng {
  state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let z = this.state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number) {
    return Math.floor(this.next() * n);
  }
  pick<T>(list: readonly T[]) {
    return list[this.int(list.length)];
  }
  chance(p: number) {
    return this.next() < p;
  }
  // Round numbers, float-unfriendly fractions and the odd extreme: where money code tends to break.
  amount() {
    return this.pick([0.001, 0.1, 0.3, 1, 2.5, 3, 7, 10, 33.33, 100, 1000, 12345.67, this.next() * 10, this.next() * 10_000]);
  }
}

const STOCK = 'BIST:AAA' as AssetId;
const US = 'NASDAQ:BBB' as AssetId;
const asset = (id: AssetId, quote: Ccy): Asset => ({ id, market: id.split(':')[0], symbol: id.split(':')[1], quote, unit: 'share', names: { en: id, tr: id }, priceSeries: id });
const BASE_ASSETS = [...CASH_ASSETS, asset(STOCK, 'TRY'), asset(US, 'USD')];

interface Scenario {
  txns: Txn[];
  prices: Map<AssetId, Series>;
  splits: Map<AssetId, Point[]>;
  fx: FxSeries;
  cpi: Series;
  usCpi?: Series;
  benchmarks: Benchmark[];
  today: Day;
}

const stepPoints = (rng: Rng, from: Day, to: Day, start: number, gap: number) => {
  const points: Point[] = [];
  let bid = start;
  for (let day = from; day <= to; day = addDays(day, 1 + rng.int(gap))) {
    points.push({ day, bid, ask: bid * 1.001 });
    bid = Math.min(Math.max(bid * (0.88 + rng.next() * 0.25), 1e-4), 1e5);
  }
  return points;
};

function marketFor(rng: Rng, today: Day) {
  const prices = new Map<AssetId, Series>();
  for (const a of CASH_ASSETS) {
    prices.set(a.id, FLAT);
  }
  for (const id of [STOCK, US]) {
    // A price history can start after the first buy, and now and then after today.
    const from = rng.chance(0.15) ? addDays(START, rng.int(SPAN + 40)) : START;
    prices.set(id, series('step', stepPoints(rng, from, today, 1 + rng.next() * 500, rng.pick([1, 3, 20]))));
  }
  const fx: FxSeries = {
    USD: series('step', stepPoints(rng, rng.chance(0.1) ? addDays(START, 100) : '2023-01-01' as Day, today, 30, 30)),
    EUR: series('step', stepPoints(rng, '2023-01-01' as Day, today, 33, 30)),
  };
  const months = (from: number) => Array.from({ length: 40 - from }, (_, i) => ({ day: `20${23 + Math.floor((i + from) / 12)}-${String(((i + from) % 12) + 1).padStart(2, '0')}-01` as Day, bid: 100 * 1.02 ** i }));
  const cpi = series('cpi', months(rng.chance(0.15) ? 15 : 0));
  const usCpi = rng.chance(0.7) ? series('cpi', months(0)) : undefined;
  const benchmarks: Benchmark[] = [
    { id: 'try-index', names: { en: 'A', tr: 'A' }, ccy: 'TRY', series: series('step', stepPoints(rng, '2023-06-01' as Day, today, 100, 7)) },
    { id: 'late-usd', names: { en: 'B', tr: 'B' }, ccy: 'USD', series: series('step', stepPoints(rng, addDays(START, 300), today, 50, 7)) },
    { id: 'cpi', names: { en: 'C', tr: 'C' }, ccy: 'TRY', series: cpi },
    { id: 'flat', names: { en: 'D', tr: 'D' }, ccy: 'USD', series: FLAT },
  ];
  return { prices, fx, cpi, usCpi, benchmarks };
}

// `heldOn` in server/entries.ts, which can't be imported here without the feeds and SQLite.
const heldOn = (txns: Txn[], splits: Map<AssetId, Point[]>, id: AssetId, day: Day) =>
  txns.flatMap(expand).reduce((q, p) => (p.day <= day && p.account.kind === 'holding' && p.account.of === id ? q + p.qty * grownBy(splits.get(id), p.day, day) : q), 0);

// `checkHoldings` in server/entries.ts: every sale must have had something to sell, by the end of its day.
const allowed = (s: Pick<Scenario, 'txns' | 'splits'>) => s.txns.every((t) => t.kind !== 'sell' || heldOn(s.txns, s.splits, t.asset, t.day) >= -DUST);

let nextId = 0;
const entry = (day: Day) => ({ id: `T${++nextId}`, day, broker: 'manual' });

function history(rng: Rng, today: Day, splits: Map<AssetId, Point[]>, lastDay = today) {
  const days = Array.from({ length: 1 + rng.int(14) }, () => addDays(START, rng.int(SPAN + 1))).filter((d) => d <= lastDay).sort();
  const txns: Txn[] = [];
  for (const day of days) {
    const ccy = rng.pick(['TRY', 'USD', 'EUR']);
    const id = rng.pick([STOCK, US]);
    const roll = rng.int(12);
    if (roll <= 4) {
      txns.push({ ...entry(day), kind: 'buy', asset: id, qty: rng.amount(), price: rng.amount(), ccy, fee: rng.chance(0.4) ? rng.amount() / 100 : 0, funding: rng.pick(['cash', 'external']) });
    } else if (roll <= 6) {
      const held = heldOn(txns, splits, id, day);
      if (held > 1e-9) {
        const qty = rng.chance(0.4) ? held : held * rng.next();
        if (qty > 0) {
          txns.push({ ...entry(day), kind: 'sell', asset: id, qty, price: rng.amount(), ccy, fee: rng.chance(0.3) ? rng.amount() / 100 : 0, funding: rng.pick(['cash', 'external']) });
        }
      }
    } else if (roll === 7) {
      txns.push({ ...entry(day), kind: rng.pick(['deposit', 'withdraw'] as const), ccy, amount: rng.amount() });
    } else if (roll === 8) {
      txns.push({ ...entry(day), kind: 'convert', from: ccy === 'TRY' ? 'USD' : 'TRY', sold: rng.amount(), ccy, bought: rng.amount() });
    } else if (roll === 9) {
      const gross = rng.amount();
      txns.push({ ...entry(day), kind: rng.pick(['dividend', 'interest'] as const), asset: rng.chance(0.5) ? id : cashOf(ccy), ccy, gross, tax: gross * rng.pick([0, 0.1, 1]) });
    } else if (roll === 10) {
      txns.push({ ...entry(day), kind: 'fee', asset: rng.chance(0.5) ? id : null, ccy, amount: rng.amount() });
    } else {
      txns.push({ ...entry(day), kind: 'depositOpen', ccy, amount: rng.amount() + 1, rate: rng.pick([0, 0.1, 0.45]), tax: rng.pick([0, 0.15]), matures: addDays(day, 1 + rng.int(500)), funding: rng.pick(['cash', 'external']) });
    }
  }
  return txns;
}

function scenario(rng: Rng, lag = false): Scenario {
  const m = marketFor(rng, TODAY);
  const splits = new Map<AssetId, Point[]>();
  for (const id of [STOCK, US]) {
    const points = m.prices.get(id)!.points;
    if (rng.chance(0.4) && points.length > 1) {
      splits.set(id, [{ day: rng.pick(points).day, bid: rng.pick([2, 3, 0.5, 1.5]) }]);
    }
  }
  if (lag) {
    // The ex-date is in the store, and that day's first price hasn't arrived: Istanbul's morning, before New York opens.
    const points = m.prices.get(STOCK)!.points.filter((p) => p.day < TODAY);
    m.prices.set(STOCK, series('step', points));
    splits.set(STOCK, [{ day: TODAY, bid: 2 }]);
  }
  const txns = history(rng, TODAY, splits);
  if (lag) {
    txns.push({ ...entry(addDays(TODAY, -300)), kind: 'buy', asset: STOCK, qty: 10, price: 100, ccy: 'TRY', fee: 0, funding: 'external' });
    txns.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    const held = heldOn(txns, splits, STOCK, TODAY);
    if (held > 0 && rng.chance(0.6)) {
      txns.push({ ...entry(TODAY), kind: 'sell', asset: STOCK, qty: held * rng.pick([0.5, 0.75, 1]), price: 50, ccy: 'TRY', fee: 0, funding: 'external' });
    }
  }
  return { txns, splits, today: TODAY, ...m };
}

const dressings = new WeakMap<Scenario, { assets: Asset[]; market: Market }>();
function dressed(s: Scenario) {
  const known = dressings.get(s);
  if (known) {
    return known;
  }
  const deposits = s.txns.filter((t) => t.kind === 'depositOpen');
  const prices = new Map(s.prices);
  for (const t of deposits) {
    prices.set(depositAsset(t).id, series('step', accrual(t)));
  }
  const assets = [...BASE_ASSETS, ...deposits.map(depositAsset)];
  const market: Market = { prices, splits: s.splits, fx: s.fx, cpi: s.cpi, usCpi: s.usCpi };
  dressings.set(s, { assets, market });
  return { assets, market };
}

const cache = new WeakMap<Scenario, Map<Period, ReturnType<typeof buildReport>>>();
function report(s: Scenario, period: Period) {
  const known = cache.get(s) ?? new Map();
  cache.set(s, known);
  if (!known.has(period)) {
    const { assets, market } = dressed(s);
    known.set(period, buildReport(assets, s.txns, market, s.benchmarks, period, s.today, PROFILE));
  }
  return known.get(period)!;
}

// What the report leaves out: an entry on an asset with no price by then.
const pricedBy = (s: Scenario, id: AssetId, day: Day) => (dressed(s).market.prices.get(id)?.points[0]?.day ?? '9999') <= day;
const countedIn = (s: Scenario) => s.txns.filter((t) => !('asset' in t) || !t.asset || pricedBy(s, t.asset, s.today));

const close = (a: number, b: number, scale = 1) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b), scale);

// The ledger's own count of an asset, added up here from the entries and not from any lot.
function unitsOf(s: Scenario, id: AssetId, day: Day, basis: Day) {
  return countedIn(s).reduce((q, t) => {
    if (t.day > day) {
      return q;
    }
    const k = grownBy(s.splits.get(id), t.day, basis);
    if ((t.kind === 'buy' || t.kind === 'sell') && t.asset === id) {
      return q + (t.kind === 'buy' ? t.qty : -t.qty) * k;
    }
    if (t.kind === 'depositOpen' && depositAsset(t).id === id) {
      return q + 1 - (t.matures <= day ? 1 : 0);
    }
    return q;
  }, 0);
}

function cashOn(s: Scenario, ccy: Ccy, day: Day) {
  return countedIn(s).reduce((sum, t) => {
    if (t.day > day) {
      return sum;
    }
    switch (t.kind) {
      case 'buy':
      case 'sell': {
        const worth = (t.kind === 'buy' ? -1 : 1) * t.qty * t.price - t.fee;
        return t.funding === 'cash' && t.ccy === ccy ? sum + worth : sum;
      }
      case 'deposit':
        return t.ccy === ccy ? sum + t.amount : sum;
      case 'withdraw':
        return t.ccy === ccy ? sum - t.amount : sum;
      case 'convert':
        return sum + (t.ccy === ccy ? t.bought : 0) - (t.from === ccy ? t.sold : 0);
      case 'dividend':
      case 'interest':
        return t.ccy === ccy ? sum + t.gross - t.tax : sum;
      case 'fee':
        return t.ccy === ccy ? sum - t.amount : sum;
      case 'depositOpen': {
        const out = t.funding === 'cash' ? -t.amount : 0;
        const days = (Date.parse(t.matures) - Date.parse(t.day)) / 86_400_000;
        const paid = t.matures <= day ? t.amount + ((t.amount * t.rate * days) / 365) * (1 - t.tax) : 0;
        return t.ccy === ccy ? sum + out + paid : sum;
      }
    }
  }, 0);
}

function valueOn(s: Scenario, day: Day, ccy: Ccy) {
  const { assets, market } = dressed(s);
  const convert = converter(s.fx, PROFILE.home);
  return assets.reduce((sum, a) => {
    const prices = market.prices.get(a.id)!;
    if (!pricedBy(s, a.id, s.today)) {
      return sum;
    }
    const q = a.market === 'CASH' ? cashOn(s, a.quote, day) : unitsOf(s, a.id, day, pricedDay(prices, day));
    if (Math.abs(q) < DUST) {
      return sum;
    }
    const first = prices.points[0].day;
    return sum + convert(q * at(prices, day < first ? first : day).bid, a.quote, ccy, day);
  }, 0);
}

function moneyIn(s: Scenario, from: Day, to: Day, ccy: Ccy) {
  const convert = converter(s.fx, PROFILE.home);
  return countedIn(s).reduce((sum, t) => {
    if (t.day <= from || t.day > to) {
      return sum;
    }
    const inCcy = (amount: number) => sum + convert(amount, t.ccy, ccy, t.day);
    if (t.kind === 'deposit') {
      return inCcy(t.amount);
    }
    if (t.kind === 'withdraw') {
      return inCcy(-t.amount);
    }
    if ((t.kind === 'buy' || t.kind === 'sell') && t.funding === 'external') {
      return inCcy((t.kind === 'buy' ? 1 : -1) * t.qty * t.price + t.fee);
    }
    if (t.kind === 'depositOpen' && t.funding === 'external') {
      return inCcy(t.amount);
    }
    return sum;
  }, 0);
}

function everyRate(r: ReturnType<typeof buildReport>) {
  const out: [string, number | null | undefined][] = [];
  const measured = (where: string, m: Record<string, { ret: number | null; perYear?: number | null }>) => {
    for (const [name, v] of Object.entries(m)) {
      out.push([`${where}.${name}.ret`, v.ret], [`${where}.${name}.perYear`, v.perYear]);
    }
  };
  measured('returns', r.returns);
  for (const h of r.holdings) {
    measured(h.assetId, h.returns);
  }
  for (const b of r.benchmarks) {
    for (const field of ['ret', 'retPerYear'] as const) {
      for (const [c, v] of Object.entries((b as Record<string, unknown>)[field] ?? {})) {
        out.push([`${b.id}.${field}.${c}`, v as number | null]);
      }
    }
  }
  return out;
}

function floorBroken(s: Scenario) {
  for (const period of PERIODS) {
    for (const [where, v] of everyRate(report(s, period))) {
      if (v !== null && v !== undefined && !(Number.isFinite(v) && v >= -1 - 1e-12)) {
        return `${period} ${where} = ${v}, below -100% or not a number`;
      }
    }
  }
  return null;
}

function lotsBroken(s: Scenario) {
  const { assets, market } = dressed(s);
  const held = positions(assets, countedIn(s), converter(s.fx, PROFILE.home), ['TRY', 'USD'], s.splits, s.today);
  for (const a of assets) {
    const lots = (held.get(a.id)?.lots ?? []).reduce((sum, lot) => sum + lot.qty, 0);
    const units = a.market === 'CASH' ? Math.max(cashOn(s, a.quote, s.today), 0) : unitsOf(s, a.id, s.today, FOREVER);
    if (a.market === 'DEPOSIT' && units === 0) {
      continue;
    }
    if (!pricedBy(s, a.id, s.today)) {
      continue;
    }
    if (Math.abs(lots - units) > 1e-6 && !close(lots, units)) {
      return `${a.id}: open lots sum to ${lots}, the entries to ${units}`;
    }
  }
  const shown = report(s, 'all').holdings;
  for (const h of shown) {
    const a = assets.find((x) => x.id === h.assetId)!;
    const expected = a.market === 'CASH' ? cashOn(s, a.quote, s.today) : unitsOf(s, a.id, s.today, pricedDay(market.prices.get(a.id)!, s.today));
    if (Math.abs(h.qty - expected) > 1e-6 && !close(h.qty, expected)) {
      return `${a.id}: the report holds ${h.qty}, the entries say ${expected}`;
    }
  }
  return null;
}

function costBroken(s: Scenario) {
  const { assets } = dressed(s);
  const convert = converter(s.fx, PROFILE.home);
  const held = positions(assets, countedIn(s), convert, ['TRY', 'USD'], s.splits, s.today);
  for (const id of [STOCK, US]) {
    const p = held.get(id);
    if (!p) {
      continue;
    }
    for (const c of ['TRY', 'USD']) {
      const bought = countedIn(s).reduce((sum, t) => (t.kind === 'buy' && t.asset === id ? sum + t.qty * convert(t.price, t.ccy, c, t.day) : sum), 0);
      const accounted = p.costBasis[c] + p.sales.reduce((sum, x) => sum + x.cost[c], 0);
      if (!close(accounted, bought, bought) && Math.abs(accounted - bought) > 1e-6) {
        return `${id} ${c}: bought for ${bought}, open lots plus sold cost come to ${accounted}`;
      }
    }
  }
  return null;
}

function holdingsBroken(s: Scenario) {
  for (const period of PERIODS) {
    const r = report(s, period);
    for (const c of PROFILE.display) {
      const parts = r.holdings.map((h) => h.value[c]);
      const scale = parts.reduce((sum, v) => sum + Math.abs(v), 1);
      const sum = parts.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - r.value[c]) > 1e-9 * scale) {
        return `${period} ${c}: holdings sum to ${sum}, the total says ${r.value[c]}`;
      }
    }
  }
  return null;
}

function valueBroken(s: Scenario) {
  const r = report(s, 'all');
  for (const c of PROFILE.display) {
    const expected = valueOn(s, s.today, c);
    if (!close(r.value[c], expected, Math.abs(expected))) {
      return `${c}: the report totals ${r.value[c]}, the entries at those prices ${expected}`;
    }
  }
  return null;
}

function gainBroken(s: Scenario) {
  for (const period of PERIODS) {
    const r = report(s, period);
    const expected = valueOn(s, r.t1, 'TRY') - valueOn(s, r.t0, 'TRY') - moneyIn(s, r.t0, r.t1, 'TRY');
    const scale = Math.abs(valueOn(s, r.t1, 'TRY')) + Math.abs(valueOn(s, r.t0, 'TRY')) + Math.abs(moneyIn(s, r.t0, r.t1, 'TRY'));
    if (!close(r.returns.home.gain, expected, scale)) {
      return `${period}: gain ${r.returns.home.gain}, value change less money in ${expected}`;
    }
  }
  return null;
}

function movedBroken(s: Scenario) {
  for (const period of PERIODS) {
    const r = report(s, period);
    const sum = r.moved.reduce((total, m) => total + m.gain.TRY, 0);
    const scale = r.moved.reduce((total, m) => total + Math.abs(m.gain.TRY), Math.abs(r.returns.home.gain) + Math.abs(r.value.TRY) + Math.abs(valueOn(s, r.t0, 'TRY')));
    if (!close(sum, r.returns.home.gain, scale)) {
      return `${period}: what moved sums to ${sum}, the portfolio gained ${r.returns.home.gain}`;
    }
  }
  return null;
}

// One asset, every trade at the day's close and no fees, never fully sold: the chained return is the price's.
function chained(rng: Rng): Scenario {
  const m = marketFor(rng, TODAY);
  const points = stepPoints(rng, START, TODAY, 10 + rng.next() * 100, 5);
  m.prices.set(STOCK, series('step', points));
  m.prices.set(US, series('step', [{ day: START, bid: 1 }]));
  const splits = new Map<AssetId, Point[]>();
  if (rng.chance(0.4)) {
    splits.set(STOCK, [{ day: rng.pick(points).day, bid: rng.pick([2, 3]) }]);
  }
  const days = [...new Set(Array.from({ length: 1 + rng.int(10) }, () => rng.pick(points).day))].sort();
  const s: Scenario = { txns: [], splits, today: TODAY, ...m };
  days.forEach((day, i) => {
    const held = heldOn(s.txns, splits, STOCK, day);
    const sell = i > 0 && rng.chance(0.4);
    s.txns.push({ ...entry(day), kind: sell ? 'sell' : 'buy', asset: STOCK, qty: sell ? held * rng.next() * 0.9 + 1e-6 : rng.amount() * 100, price: at(m.prices.get(STOCK)!, day).bid, ccy: 'TRY', fee: 0, funding: 'external' });
  });
  return s;
}

function chainBroken(s: Scenario) {
  const stock = s.prices.get(STOCK)!;
  for (const period of PERIODS.filter((p) => p !== 'all')) {
    const r = report(s, period);
    const firstBuy = s.txns[0].day;
    const from = r.t0 > firstBuy ? r.t0 : firstBuy;
    const expected = (at(stock, r.t1).bid * grownBy(s.splits.get(STOCK), from, r.t1)) / at(stock, from).bid - 1;
    const ret = r.returns.home.ret;
    if (ret === null || Math.abs(ret - expected) > 1e-7 * Math.max(1, Math.abs(expected))) {
      return `${period}: chained return ${ret}, the price did ${expected}`;
    }
  }
  return null;
}

interface Check<C> {
  id: string;
  invariant: string;
  harm: string;
  covers: string;
  cases: () => Iterable<C>;
  broken: (c: C) => string | null;
  shrink?: (c: C, still: (c: C) => boolean) => C;
  show?: (c: C) => unknown;
  // A failure already reported to the owner. It stays red in the output and doesn't fail the run.
  finding?: string;
}

const failing = <C>(check: Check<C>, c: C) => {
  try {
    return check.broken(c);
  } catch (e) {
    return `threw: ${(e as Error).message}`;
  }
};

// Drops entries and splits while the failure stands and the history stays one that `checkHoldings` accepts.
function shrinkScenario(s: Scenario, still: (c: Scenario) => boolean) {
  let best = s;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = best.txns.length - 1; i >= 0; i--) {
      const shorter = { ...best, txns: best.txns.filter((_, j) => j !== i) };
      if (allowed(shorter) && still(shorter)) {
        best = shorter;
        changed = true;
      }
    }
    for (const id of best.splits.keys()) {
      const splits = new Map(best.splits);
      splits.delete(id);
      const fewer = { ...best, splits };
      if (allowed(fewer) && still(fewer)) {
        best = fewer;
        changed = true;
      }
    }
  }
  return best;
}

const showScenario = (s: Scenario) => {
  const ids = new Set(s.txns.flatMap((t) => ('asset' in t && t.asset ? [t.asset] : [])));
  return {
    today: s.today,
    txns: s.txns.map(({ id, broker, ...rest }) => rest),
    splits: Object.fromEntries(s.splits),
    prices: Object.fromEntries([...s.prices].filter(([id]) => ids.has(id) && !id.startsWith('CASH:')).map(([id, p]) => [id, p.points.slice(-3).map(({ day, bid }) => ({ day, bid }))])),
  };
};

function* scenarios(seed: number, runs: number, make: (rng: Rng) => Scenario) {
  const rng = new Rng(seed);
  for (let i = 0; i < runs; i++) {
    const s = make(rng);
    if (allowed(s)) {
      yield s;
    }
  }
}

// Every history up to `length` entries over a small alphabet, on one fixed made-up market with a split and a crash.
function* exhaustive(length: number) {
  const rng = new Rng(7);
  const m = marketFor(rng, TODAY);
  const day = (n: number) => addDays(START, n);
  m.prices.set(STOCK, series('step', [{ day: day(0), bid: 100 }, { day: day(100), bid: 80 }, { day: day(200), bid: 30 }, { day: day(300), bid: 1e-3 }]));
  m.prices.set(US, series('step', [{ day: START, bid: 1 }]));
  m.prices.set(cashOf('EUR'), FLAT);
  const splits = new Map<AssetId, Point[]>([[STOCK, [{ day: day(200), bid: 2 }]]]);
  const on = [day(10), day(200), day(250)];
  const trade = (kind: 'buy' | 'sell', qty: number, funding: 'cash' | 'external', price: number) => (d: Day): Txn => ({ ...entry(d), kind, asset: STOCK, qty, price, ccy: 'TRY', fee: 0, funding });
  const alphabet: ((d: Day) => Txn)[] = [
    trade('buy', 1, 'external', 100),
    trade('buy', 2, 'cash', 50),
    trade('sell', 1, 'cash', 80),
    trade('sell', 2, 'external', 30),
    (d) => ({ ...entry(d), kind: 'deposit', ccy: 'TRY', amount: 100 }),
    (d) => ({ ...entry(d), kind: 'withdraw', ccy: 'TRY', amount: 150 }),
    (d) => ({ ...entry(d), kind: 'fee', asset: STOCK, ccy: 'TRY', amount: 1 }),
    (d) => ({ ...entry(d), kind: 'fee', asset: null, ccy: 'TRY', amount: 1 }),
  ];
  const letters = on.flatMap((d) => alphabet.map((make) => () => make(d)));
  function* grow(prefix: (() => Txn)[]): Generator<Scenario> {
    if (prefix.length > 0) {
      const s: Scenario = { txns: prefix.map((f) => f()), splits, today: TODAY, ...m };
      if (allowed(s)) {
        yield s;
      }
    }
    if (prefix.length < length) {
      for (const [i, letter] of letters.entries()) {
        if (prefix.length === 0 || i >= Math.floor(letters.indexOf(prefix.at(-1)!) / alphabet.length) * alphabet.length) {
          yield* grow([...prefix, letter]);
        }
      }
    }
  }
  yield* grow([]);
}

function* validEntries() {
  const sizes = [1e-9, 0.01, 0.1, 1, 3.7, 1e6, 1e12];
  const base = entry('2025-03-01' as Day);
  for (const qty of sizes) {
    for (const price of [0, ...sizes]) {
      for (const fee of [0, 0.1, 1e6]) {
        for (const funding of ['cash', 'external'] as const) {
          for (const kind of ['buy', 'sell'] as const) {
            yield { ...base, kind, asset: STOCK, qty, price, ccy: 'TRY', fee, funding } satisfies Txn;
          }
        }
      }
    }
  }
  for (const amount of sizes) {
    yield { ...base, kind: 'deposit', ccy: 'USD', amount } satisfies Txn;
    yield { ...base, kind: 'withdraw', ccy: 'USD', amount } satisfies Txn;
    yield { ...base, kind: 'fee', asset: null, ccy: 'USD', amount } satisfies Txn;
    yield { ...base, kind: 'fee', asset: STOCK, ccy: 'USD', amount } satisfies Txn;
    for (const other of sizes) {
      yield { ...base, kind: 'convert', from: 'TRY', sold: amount, ccy: 'USD', bought: other } satisfies Txn;
    }
    for (const part of [0, 0.15, 1]) {
      yield { ...base, kind: 'dividend', asset: STOCK, ccy: 'TRY', gross: amount, tax: amount * part } satisfies Txn;
      yield { ...base, kind: 'interest', asset: cashOf('TRY'), ccy: 'TRY', gross: amount, tax: amount * part } satisfies Txn;
    }
    for (const rate of [0, 1e-9, 0.1, 0.45, 5]) {
      for (const tax of [0, 0.15, 0.999]) {
        for (const days of [1, 32, 365, 3650]) {
          for (const funding of ['cash', 'external'] as const) {
            yield { ...base, kind: 'depositOpen', ccy: 'TRY', amount, rate, tax, matures: addDays(base.day, days), funding } satisfies Txn;
          }
        }
      }
    }
  }
  const rng = new Rng(SEED);
  for (let i = 0; i < RUNS * 40; i++) {
    yield* history(rng, TODAY, new Map()).filter((t) => t.kind !== 'sell' || t.qty > 0);
  }
}

function postingsBroken(t: Txn) {
  const postings = expand(t);
  const days = new Map<Day, { sum: number; scale: number }>();
  for (const p of postings) {
    if (!Number.isFinite(p.amount) || !Number.isFinite(p.qty)) {
      return `a posting isn't finite: ${JSON.stringify(p)}`;
    }
    if (p.ccy !== t.ccy) {
      return `a posting is in ${p.ccy}, the entry in ${t.ccy}`;
    }
    const d = days.get(p.day) ?? { sum: 0, scale: 1 };
    days.set(p.day, { sum: d.sum + p.amount, scale: d.scale + Math.abs(p.amount) });
  }
  for (const [day, { sum, scale }] of days) {
    if (Math.abs(sum) > 1e-9 * scale) {
      return `postings on ${day} sum to ${sum}`;
    }
  }
  return null;
}

const badEntries: [string, Txn][] = (() => {
  const base = entry('2025-03-01' as Day);
  const buy: Txn = { ...base, kind: 'buy', asset: STOCK, qty: 1, price: 1, ccy: 'TRY', fee: 0, funding: 'cash' };
  const deposit: Txn = { ...base, kind: 'deposit', ccy: 'TRY', amount: 1 };
  const convert: Txn = { ...base, kind: 'convert', from: 'USD', sold: 1, ccy: 'TRY', bought: 30 };
  const dividend: Txn = { ...base, kind: 'dividend', asset: STOCK, ccy: 'TRY', gross: 10, tax: 1 };
  const fee: Txn = { ...base, kind: 'fee', asset: STOCK, ccy: 'TRY', amount: 1 };
  const term: Txn = { ...base, kind: 'depositOpen', ccy: 'TRY', amount: 100, rate: 0.4, tax: 0.1, matures: '2025-06-01' as Day, funding: 'cash' };
  const bad = [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const out: [string, Txn][] = [];
  const spoil = (t: Txn, field: string, values: unknown[]) => {
    for (const v of values) {
      out.push([`${t.kind}.${field}=${v}`, { ...t, [field]: v } as Txn]);
    }
  };
  spoil(buy, 'qty', [0, ...bad]);
  spoil(buy, 'price', bad);
  spoil(buy, 'fee', bad);
  spoil({ ...buy, kind: 'sell' } as Txn, 'qty', [0, ...bad]);
  spoil(buy, 'asset', ['CASH:USD']);
  spoil(deposit, 'amount', [0, ...bad]);
  spoil({ ...deposit, kind: 'withdraw' } as Txn, 'amount', [0, ...bad]);
  spoil(convert, 'sold', [0, ...bad]);
  spoil(convert, 'bought', [0, ...bad]);
  spoil(convert, 'from', ['TRY']);
  spoil(dividend, 'gross', [0, ...bad]);
  spoil(dividend, 'tax', [10.01, ...bad]);
  spoil(fee, 'amount', [0, ...bad]);
  spoil(term, 'amount', [0, ...bad]);
  spoil(term, 'rate', bad);
  spoil(term, 'tax', [1, ...bad]);
  spoil(term, 'matures', ['2025-03-01', '2025-02-28']);
  return out;
})();

function* randomFlows() {
  const rng = new Rng(SEED);
  const flat = () => FLAT;
  const cpi = () => series('cpi', Array.from({ length: 30 }, (_, i) => ({ day: `20${23 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01` as Day, bid: 100 * 1.03 ** i })));
  for (let i = 0; i < RUNS * 8; i++) {
    const flows: Flow[] = Array.from({ length: 1 + rng.int(8) }, () => ({ day: addDays(START, rng.int(700)), amount: (rng.chance(0.3) ? -1 : 1) * rng.amount() }));
    yield { flows, v1: rng.pick([0, 1e-6, 1, rng.amount(), -rng.amount()]), s: rng.chance(0.5) ? flat() : cpi() };
  }
}

function* singleFlows() {
  const rng = new Rng(SEED);
  for (let i = 0; i < RUNS * 8; i++) {
    yield { amount: rng.amount(), v1: rng.amount(), days: 1 + rng.int(3000) };
  }
}

const noAsset = (t: Txn) => t.kind === 'fee' && t.asset === null;

const reportChecks = (runs: number): Check<Scenario>[] => {
  // One pool for every check, so a report built for one is there for the next.
  const pool = <T>(make: () => Iterable<T>) => {
    let known: T[] | undefined;
    return () => (known ??= [...make()]);
  };
  const each = pool(() => scenarios(SEED + 1, runs, (rng) => scenario(rng)));
  const lagged = pool(() => scenarios(SEED + 2, runs, (rng) => scenario(rng, true)));
  const small = pool(() => exhaustive(DEPTH));
  const both = () => [...each(), ...small()];
  const common = { shrink: shrinkScenario, show: showScenario };
  return [
    {
      ...common,
      id: 'R1',
      invariant: 'No return in a report, of any holding, in any period, currency or yardstick, is below -100%, or not a number.',
      harm: 'A return past a total loss tells the owner something impossible and misranks them against every yardstick.',
      covers: 'buildReport timeWeighted, sinceBought, lotsPerYear, currencyMove, retIn',
      cases: both,
      broken: floorBroken,
    },
    {
      ...common,
      id: 'R1-lag',
      invariant: 'The same floor holds on an ex-date whose first post-split price has not arrived.',
      harm: 'For the hours before that price, a holding sold on its ex-date shows a return below -100% and a negative value.',
      covers: 'qtyOnDay split basis in buildReport against positions',
      cases: lagged,
      broken: floorBroken,
    },
    {
      ...common,
      id: 'R3',
      invariant: 'Traded at the close with no fees and never sold out, the portfolio\'s chained return equals the price\'s return, however much money moved.',
      harm: 'Otherwise a large deposit waters down a day, the bug the time-weighted chain exists to prevent.',
      covers: 'buildReport timeWeighted',
      cases: () => scenarios(SEED + 3, runs, chained),
      broken: chainBroken,
      shrink: undefined,
    },
    {
      ...common,
      id: 'L1',
      invariant: 'Open lots sum to the quantity the entries give, for stocks and deposits, through splits and FIFO sales. Cash lots sum to a positive balance. The report holds that quantity too.',
      harm: 'Cost basis, average cost and the return since purchase are worked out over the wrong shares.',
      covers: 'positions, buildReport qtyOnDay, buysFirst, overdrawn',
      cases: both,
      broken: lotsBroken,
    },
    {
      ...common,
      id: 'L2',
      invariant: 'What was paid for an asset equals the cost of its open lots plus the cost of what was sold.',
      harm: 'Realized gains and tax figures are wrong in a way nothing else shows.',
      covers: 'positions FIFO take loop, grow',
      cases: both,
      broken: costBroken,
    },
    {
      ...common,
      id: 'L3-lag',
      invariant: 'Open lots sum to the quantity the report shows on an ex-date whose first post-split price has not arrived.',
      harm: 'The holdings row pairs the old quantity and old price with an average cost already cut by the split.',
      covers: 'positions grow(FOREVER) against qtyOnDay pricedDay basis',
      cases: lagged,
      broken: (s) => {
        const { assets } = dressed(s);
        const held = positions(assets, countedIn(s), converter(s.fx, PROFILE.home), PROFILE.display, s.splits, s.today);
        const h = report(s, 'all').holdings.find((x) => x.assetId === STOCK);
        const lots = (held.get(STOCK)?.lots ?? []).reduce((sum, lot) => sum + lot.qty, 0);
        const qty = h?.qty ?? 0;
        return Math.abs(lots - qty) > 1e-6 ? `open lots hold ${lots}, the report shows ${qty}` : null;
      },
    },
    {
      ...common,
      id: 'L4',
      invariant: 'A term deposit that has matured has no open lot.',
      harm: 'A position that no longer exists keeps a cost basis, though no screen shows one today.',
      covers: 'positions depositOpen branch',
      cases: each,
      broken: (s) => {
        const { assets } = dressed(s);
        const held = positions(assets, countedIn(s), converter(s.fx, PROFILE.home), PROFILE.display, s.splits, s.today);
        for (const t of countedIn(s)) {
          if (t.kind === 'depositOpen' && t.matures <= s.today && (held.get(depositAsset(t).id)?.lots.length ?? 0) > 0) {
            return `${depositAsset(t).id} matured on ${t.matures} and still has an open lot`;
          }
        }
        return null;
      },
    },
    {
      ...common,
      id: 'H1',
      invariant: 'The holdings listed sum to the portfolio total, in every period and display currency.',
      harm: 'The headline number disagrees with the rows under it, and negative cash can inflate it unseen.',
      covers: 'buildReport holdings, valueOnDay',
      cases: both,
      broken: holdingsBroken,
    },
    {
      ...common,
      id: 'H2',
      invariant: 'The total equals the entries\' quantities at the day\'s bid, added up independently of the report.',
      harm: 'The headline number is wrong even when it agrees with its own rows.',
      covers: 'buildReport valueOnDay, qtyOnDay, converter',
      cases: both,
      broken: valueBroken,
    },
    {
      ...common,
      id: 'G1',
      invariant: 'The gain over a window is the change in value less the money that came in.',
      harm: 'A deposit reads as profit, or a withdrawal as a loss.',
      covers: 'buildReport flowsOnKey, against; shadow; ledger inside',
      cases: both,
      broken: gainBroken,
    },
    {
      ...common,
      id: 'G2',
      invariant: 'What moved, per asset, sums to the portfolio\'s gain, when every fee names an asset.',
      harm: 'The list of winners and losers doesn\'t explain the headline gain.',
      covers: 'buildReport moved; ledger inside',
      cases: () => both().filter((s) => !s.txns.some(noAsset)),
      broken: movedBroken,
    },
    {
      ...common,
      id: 'G3',
      invariant: 'The same sum holds with a fee that names no asset.',
      harm: 'A general account fee lowers the portfolio\'s gain and appears nowhere in what moved.',
      covers: 'buildReport moved; ledger inside, expense of null',
      cases: () => both().filter((s) => s.txns.some(noAsset)),
      broken: movedBroken,
    },
  ];
};

const checks: Check<any>[] = [
  {
    id: 'E1',
    invariant: 'Every valid entry expands, every posting is finite, and postings balance on each day they fall.',
    harm: 'Money appears or vanishes, and an entry that should save is refused.',
    covers: 'ledger.ts expand, grossOf',
    cases: validEntries,
    broken: postingsBroken,
    show: (t: Txn) => t,
  },
  {
    id: 'E2',
    invariant: 'An entry that breaks a rule of expand is refused, so no ledger can hold it.',
    harm: 'A NaN or a negative quantity reaches every total.',
    covers: 'ledger.ts need, the balance guard',
    cases: () => badEntries,
    broken: ([, t]: [string, Txn]) => {
      try {
        expand(t);
      } catch {
        return null;
      }
      return 'accepted';
    },
    show: ([name]: [string, Txn]) => name,
  },
  ...reportChecks(RUNS),
  {
    id: 'R2',
    invariant: 'yearlyReturn gives null, or a rate in [-100%, +100,000%] that solves its own equation, for any flows and any final value.',
    harm: 'A yearly rate below -100% or NaN reaches the screen.',
    covers: 'outpace.ts yearlyReturn',
    cases: randomFlows,
    broken: ({ flows, v1, s }: { flows: Flow[]; v1: number; s: Series }) => {
      const r = yearlyReturn(flows, v1, TODAY, s);
      if (r === null) {
        return null;
      }
      if (!Number.isFinite(r) || r < -1 || r > 1000) {
        return `rate ${r}`;
      }
      // A rate is only an answer if it turns the money into the final value.
      const end = at(s, TODAY).bid;
      const terms = flows.map((f) => ((f.amount * end) / at(s, f.day).bid) * (1 + r) ** ((Date.parse(TODAY) - Date.parse(f.day)) / (365 * 86_400_000)));
      const left = terms.reduce((sum, v) => sum + v, 0) - v1;
      const scale = terms.reduce((sum, v) => sum + Math.abs(v), Math.abs(v1));
      return Math.abs(left) <= 1e-6 * scale ? null : `rate ${r} leaves ${left} unexplained`;
    },
    show: ({ flows, v1, s }: { flows: Flow[]; v1: number; s: Series }) => ({ flows, v1, mode: s === FLAT ? 'flat' : 'cpi' }),
  },
  {
    id: 'R4',
    invariant: 'One amount in, one value out: yearlyReturn is (value / amount)^(1 / years) - 1, whenever that lies inside its search range.',
    harm: 'The yearly rate is a number that no bank rate would have produced.',
    covers: 'outpace.ts yearlyReturn',
    cases: singleFlows,
    broken: ({ amount, v1, days }: { amount: number; v1: number; days: number }) => {
      const exact = (v1 / amount) ** (365 / days) - 1;
      const r = yearlyReturn([{ day: addDays(TODAY, -days), amount }], v1, TODAY, FLAT);
      if (exact <= -0.9999 || exact >= 1000) {
        return r === null ? null : `rate ${r} outside the range, expected null`;
      }
      return r !== null && Math.abs(r - exact) <= 1e-9 * Math.max(1, Math.abs(exact)) ? null : `rate ${r}, exact ${exact}`;
    },
  },
  {
    id: 'R5',
    invariant: 'Against a flat series the shadow portfolio is the opening value plus the money in, and against any series it is each amount grown by that series.',
    harm: 'Every benchmark comparison is off.',
    covers: 'outpace.ts shadow',
    cases: function* () {
      for (const { flows, v1, s } of randomFlows()) {
        yield { flows, v0: Math.abs(v1), s };
      }
    },
    broken: ({ flows, v0, s }: { flows: Flow[]; v0: number; s: Series }) => {
      const t0 = addDays(START, -1);
      const measured = s === FLAT ? FLAT : series('cpi', s.points);
      const flat = shadow(flows, v0, t0, TODAY, FLAT);
      const money = flows.reduce((sum, f) => sum + f.amount, v0);
      if (!close(flat, money, money)) {
        return `flat shadow ${flat}, money ${money}`;
      }
      const end = at(measured, TODAY).bid;
      const grown = flows.reduce((sum, f) => sum + (f.amount * end) / at(measured, f.day).bid, v0 === 0 ? 0 : (v0 * end) / at(measured, t0).bid);
      const worth = shadow(flows, v0, t0, TODAY, measured);
      return close(worth, grown, Math.abs(grown)) ? null : `shadow ${worth}, expected ${grown}`;
    },
  },
];

// Reported to the owner, reproduced on the current code. Remove an entry when the code is fixed; a fixed check that
// still has one here prints PASS, so nothing hides it.
const FINDINGS: Record<string, string> = {
  'R1-lag': 'F1: a sale on an ex-date before its first price goes negative',
  'L3-lag': 'F2: lots count a split before the report does',
  G3: 'F4: a fee with no asset is in no asset\'s gain',
};

const results = [];
const began = Date.now();
for (const check of checks) {
  if (ONLY && !ONLY.includes(check.id)) {
    continue;
  }
  let cases = 0;
  let failures = 0;
  let first: { reason: string; example: unknown } | null = null;
  const started = Date.now();
  // Generating a history calls expand too, so a broken ledger can stop the run here, before any case.
  try {
    for (const c of check.cases()) {
      cases++;
      const reason = failing(check, c);
      if (reason !== null) {
        failures++;
        if (!first) {
          const small = check.shrink ? check.shrink(c, (x: unknown) => failing(check, x) !== null) : c;
          first = { reason: failing(check, small) ?? reason, example: check.show ? check.show(small) : small };
        }
      }
    }
  } catch (e) {
    failures++;
    first ??= { reason: `threw while generating cases: ${(e as Error).message}`, example: null };
  }
  const finding = FINDINGS[check.id];
  const r = { id: check.id, invariant: check.invariant, status: failures === 0 ? 'PASS' : 'FAIL', known: failures > 0 && finding !== undefined, cases, failures, first, ms: Date.now() - started };
  results.push(r);
  if (!JSON_OUT) {
    console.log(`${r.status === 'PASS' ? 'PASS' : r.known ? 'FAIL (known finding)' : 'FAIL'}  ${r.id.padEnd(7)} ${r.cases} cases, ${r.failures} failing, ${r.ms} ms  ${r.invariant}`);
    if (r.first) {
      console.log(`      ${r.first.reason}\n      ${JSON.stringify(r.first.example)}`);
    }
  }
}

const unexpected = results.filter((r) => r.status === 'FAIL' && !r.known);
if (JSON_OUT) {
  console.log(JSON.stringify(results));
} else {
  console.log(`node ${process.version}, seed ${SEED}, runs ${RUNS}, ${results.filter((r) => r.status === 'PASS').length} passed, ${results.length - results.filter((r) => r.status === 'PASS').length} failed, ${unexpected.length} unexpected, ${Date.now() - began} ms`);
}
process.exitCode = unexpected.length === 0 ? 0 : 1;
