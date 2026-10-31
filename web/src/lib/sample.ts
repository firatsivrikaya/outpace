// Made-up portfolio for the main screen when no server answers. None of it comes from a real account.
import { PERIODS, type ClassId, type Freshness, type HoldingView, type Money, type Names, type Period, type View } from '../../../shared/view.ts';

type Returns = View['periods'][Period]['returns'];
type Quote = 'TRY' | 'USD' | 'EUR';

interface Source {
  id: string;
  name: string;
  en?: { name?: string };
  state: Freshness;
  // Minutes since the last good price.
  age: number;
}

interface Holding {
  id: string;
  cls: ClassId;
  name: string;
  detail?: string;
  en?: { name?: string; detail?: string };
  qty: number;
  unit: 'g' | 'piece' | 'share' | 'coin' | 'cash';
  quote: Quote;
  // Price in the quote currency: what a dealer pays (bid) and asks. A fund has one price.
  bid: number;
  ask: number;
  // Return since purchase in the quote currency, and years held.
  ret: number;
  held: number;
  bought: string;
  cost: number;
  source: string;
}

// Bank quotes in lira per unit: the bank buys at bid and sells at ask.
const FX = { USD: { bid: 49.7, ask: 49.79 }, EUR: { bid: 57.61, ask: 57.73 } } as const;
type Display = 'TRY' | 'USD';
const USDTRY = FX.USD.bid;
const rate = (q: Quote) => (q === 'TRY' ? 1 : FX[q].bid);

// Converts at the rate a bank would actually give: selling foreign currency for lira gets its bid, and buying
// dollars with lira pays the dollar's ask. A euro amount shown in dollars crosses through lira.
function convert(amount: number, from: Quote, to: Display) {
  if (from === to) {
    return amount;
  }
  const lira = amount * rate(from);
  return to === 'TRY' ? lira : lira / FX.USD.ask;
}

// Years in each window, and the market over it: change in USD/TRY and EUR/TRY, and TÜİK CPI.
const YEARS: Record<Exclude<Period, 'all'>, number> = { d: 1 / 252, w: 1 / 52, m: 1 / 12, ytd: 0.82, y: 1 };
const ANNUAL = { USD: 0.19, EUR: 0.22, CPI: 0.3 };
const fxOver = (q: Quote, years: number) => (q === 'TRY' ? 0 : (1 + ANNUAL[q]) ** years - 1);
const cpiOver = (years: number) => (1 + ANNUAL.CPI) ** years - 1;
const US_CPI = 0.03;

const SOURCES: Source[] = [
  { id: 'tcmb', name: 'TCMB + canlı kur', en: { name: 'TCMB + live rate' }, state: 'live', age: 1 },
  { id: 'gram', name: 'Ons × USD/TRY', en: { name: 'Ounce × USD/TRY' }, state: 'live', age: 3 },
  { id: 'tefas', name: 'TEFAS', state: 'pending', age: 1260 },
  { id: 'bist', name: 'İş Yatırım', state: 'failed', age: 1090 },
  { id: 'crypto', name: 'Binance', state: 'live', age: 0.3 },
  { id: 'alpaca', name: 'Alpaca', state: 'pending', age: 960 },
];


const HOLDINGS: Holding[] = [
  { id: 'gram', cls: 'gold', name: 'GAUTRY', detail: 'Gram altın · 24\u00a0ayar', en: { detail: 'Gram gold · 24\u00a0karat' }, qty: 25, unit: 'g', quote: 'TRY', bid: 6470.96, ask: 6471.83, ret: 0.78, held: 1.6, bought: '2025-03-12', cost: 4014, source: 'gram' },
  { id: 'ceyrek', cls: 'gold', name: 'CEYREK', detail: 'Çeyrek altın · 1,75\u00a0g · 22\u00a0ayar', en: { detail: 'Quarter gold coin · 1.75\u00a0g, 22\u00a0karat' }, qty: 6, unit: 'piece', quote: 'TRY', bid: 10392, ask: 10632, ret: 0.7, held: 1.4, bought: '2025-05-20', cost: 6713, source: 'gram' },
  { id: 'cumhuriyet', cls: 'gold', name: 'CUMHURIYET', detail: 'Cumhuriyet altını · 7,02\u00a0g · 22\u00a0ayar', en: { detail: 'Republic gold coin · 7.02\u00a0g, 22\u00a0karat' }, qty: 2, unit: 'piece', quote: 'TRY', bid: 43082, ask: 43724, ret: 0.62, held: 1.2, bought: '2025-08-02', cost: 29090, source: 'gram' },
  { id: 'bilezik', cls: 'gold', name: 'BILEZIK22', detail: 'Bilezik · 22\u00a0ayar', en: { detail: 'Gold bracelet · 22\u00a0karat' }, qty: 10.5, unit: 'g', quote: 'TRY', bid: 5923.83, ask: 5930.78, ret: 0.39, held: 1.1, bought: '2025-09-14', cost: 4262, source: 'gram' },
  { id: 'usd', cls: 'fx', name: 'USDTRY', detail: 'ABD doları', en: { detail: 'US dollar' }, qty: 3200, unit: 'cash', quote: 'USD', bid: 1, ask: 1, ret: 0, held: 0.9, bought: '2025-11-30', cost: 41.8, source: 'tcmb' },
  { id: 'eur', cls: 'fx', name: 'EURTRY', detail: 'Euro', qty: 1550, unit: 'cash', quote: 'EUR', bid: 1, ask: 1, ret: 0, held: 0.8, bought: '2026-01-08', cost: 48.1, source: 'tcmb' },
  { id: 'try', cls: 'fx', name: 'TRY', detail: 'Türk lirası', en: { detail: 'Turkish lira' }, qty: 18450, unit: 'cash', quote: 'TRY', bid: 1, ask: 1, ret: 0, held: 0.1, bought: '2026-09-22', cost: 1, source: 'tcmb' },
  { id: 'tte', cls: 'fund', name: 'TTE', detail: 'İş Portföy BIST Teknoloji Hisse Fonu', en: { detail: 'İş Portföy BIST technology equity fund' }, qty: 184500, unit: 'share', quote: 'TRY', bid: 0.988548, ask: 0.988548, ret: 0.226, held: 0.9, bought: '2025-12-04', cost: 0.8063, source: 'tefas' },
  { id: 'mac', cls: 'fund', name: 'MAC', detail: 'Marmara Capital Hisse Fonu', en: { detail: 'Marmara Capital equity fund' }, qty: 2140, unit: 'share', quote: 'TRY', bid: 45.0, ask: 45.0, ret: 0.449, held: 1.3, bought: '2025-07-01', cost: 31.06, source: 'tefas' },
  { id: 'vadeli', cls: 'deposit', name: '32 gün vadeli', detail: 'Yıllık %42 · vade 11 Kasım', en: { name: '32-day deposit', detail: '42% a year · matures 11 Nov' }, qty: 1, unit: 'cash', quote: 'TRY', bid: 205524, ask: 205524, ret: 0.0276, held: 0.05, bought: '2026-10-10', cost: 200000, source: 'tcmb' },
  { id: 'thyao', cls: 'bist', name: 'THYAO', detail: 'Türk Hava Yolları', en: { detail: 'Turkish Airlines' }, qty: 400, unit: 'share', quote: 'TRY', bid: 273.5, ask: 273.75, ret: 0.183, held: 1.0, bought: '2025-10-21', cost: 231.2, source: 'bist' },
  { id: 'asels', cls: 'bist', name: 'ASELS', detail: 'Aselsan', qty: 250, unit: 'share', quote: 'TRY', bid: 172.4, ask: 172.6, ret: 0.85, held: 1.5, bought: '2025-04-17', cost: 100.7, source: 'bist' },
  { id: 'btc', cls: 'crypto', name: 'BTC', detail: 'Bitcoin', qty: 0.02, unit: 'coin', quote: 'TRY', bid: 4002630, ask: 4003659, ret: 0.331, held: 1.2, bought: '2025-08-10', cost: 3007200, source: 'crypto' },
  { id: 'eth', cls: 'crypto', name: 'ETH', detail: 'Ethereum', qty: 0.4, unit: 'coin', quote: 'TRY', bid: 152300, ask: 152410, ret: -0.084, held: 0.7, bought: '2026-02-03', cost: 166270, source: 'crypto' },
  { id: 'qqqm', cls: 'us', name: 'QQQM', detail: 'Invesco Nasdaq 100', qty: 18, unit: 'share', quote: 'USD', bid: 252.1, ask: 252.2, ret: 0.29, held: 1.4, bought: '2025-05-28', cost: 207.6, source: 'alpaca' },
  { id: 'spy', cls: 'us', name: 'SPY', detail: 'SPDR S&P 500', qty: 4, unit: 'share', quote: 'USD', bid: 690.4, ask: 690.6, ret: 0.162, held: 1.1, bought: '2025-09-02', cost: 594.1, source: 'alpaca' },
];

// The lira per unit a holding cost: cash and deposits are costed in lira, everything else in its quote currency.
const costCcy = (h: Holding): Quote => (h.unit === 'cash' ? 'TRY' : h.quote);

// What a bank would have given `ago` years back, with the same dated FX moves the returns use.
function convertThen(amount: number, from: Quote, to: Display, ago: number) {
  const lira = from === 'TRY' ? amount : (amount * rate(from)) / (1 + fxOver(from, ago));
  return to === 'TRY' ? lira : lira / (FX.USD.ask / (1 + fxOver('USD', ago)));
}

interface Trade {
  day: string;
  kind: 'buy' | 'sell';
  qty: number;
  // Per unit, in the holding's cost currency.
  price: number;
  // What changed hands, in the display currency at that day's rate.
  amount: number;
}

const STEP: Record<Holding['unit'], number> = { piece: 1, share: 1, g: 0.5, coin: 0, cash: 0 };
const snap = (q: number, step: number) => (step ? Math.round(q / step) * step : q);
const yearsAfter = (day: string, years: number) => new Date(Date.parse(day) + years * 365.25 * 864e5).toISOString().slice(0, 10);

// Two buys and a smaller sell that leave today's quantity at the average cost. Lira cash and deposits are not
// traded, so they have none.
function tradesOf(h: Holding, to: Display): Trade[] {
  if (h.id === 'try' || h.cls === 'deposit') {
    return [];
  }
  const step = STEP[h.unit];
  const first = Math.min(h.qty, snap(h.qty * 0.6, step) || h.qty);
  const sold = first === h.qty ? 0 : snap(h.qty * 0.1, step);
  const second = h.qty + sold - first;
  const p1 = second ? h.cost * 0.9 : h.cost;
  const p2 = second ? (h.cost * (first + second) - p1 * first) / second : 0;
  const rows: Omit<Trade, 'amount'>[] = [
    { day: h.bought, kind: 'buy', qty: first, price: p1 },
    { day: yearsAfter(h.bought, h.held * 0.4), kind: 'buy', qty: second, price: p2 },
    { day: yearsAfter(h.bought, h.held * 0.75), kind: 'sell', qty: sold, price: h.cost * (1 + h.ret * 0.6) },
  ];
  return rows
    .filter((t) => t.qty > 0)
    .map((t) => {
      const ago = h.held * (1 - (Date.parse(t.day) - Date.parse(h.bought)) / (h.held * 365.25 * 864e5));
      return { ...t, amount: convertThen(t.qty * t.price, costCcy(h), to, ago) };
    });
}

// What today's quantity cost, at the rates of the days it was bought.
function paidIn(h: Holding, to: Display) {
  const buys = tradesOf(h, to).filter((t) => t.kind === 'buy');
  if (buys.length === 0) {
    return convert(h.qty * h.cost, costCcy(h), to);
  }
  const bought = buys.reduce((a, t) => a + t.qty, 0);
  return (buys.reduce((a, t) => a + t.amount, 0) * h.qty) / bought;
}

interface Growth {
  try: number;
  usd: number;
  real: number;
  realUsd: number;
  // Gain in lira over the window.
  gain: number;
}

const valueOf = (h: Holding) => h.qty * h.bid * rate(h.quote);
const valueIn = (h: Holding, to: Display) => convert(h.qty * h.bid, h.quote, to);

// A small fixed wobble so short windows don't all move together.
const wobble = (h: Holding, p: Period) => {
  const n = [...(h.id + p)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
  return ((n % 41) - 20) / (p === 'd' ? 2000 : p === 'w' ? 800 : 400);
};

// TRY, USD and real return of one holding over a window, all from the same quote-currency move, the dated FX
// change and CPI, the way the backend will derive them.
function returnsOf(h: Holding, p: Period): Growth {
  const years = p === 'all' ? h.held : Math.min(YEARS[p], h.held);
  const own =
    p === 'all' || years === h.held ? h.ret : (1 + h.ret) ** (years / h.held) - 1 + (h.ret === 0 ? 0 : wobble(h, p));
  const tryRet = (1 + own) * (1 + fxOver(h.quote, years)) - 1;
  const usdRet = (1 + tryRet) / (1 + fxOver('USD', years)) - 1;
  const realRet = (1 + tryRet) / (1 + cpiOver(years)) - 1;
  const v = valueOf(h);
  return { try: tryRet, usd: usdRet, real: realRet, realUsd: (1 + usdRet) / (1 + US_CPI) ** years - 1, gain: v - v / (1 + tryRet) };
}

// What the same money would be worth had it gone into each benchmark on the same days. Inflation is one of them:
// beating TÜFE is the real return. The backend will hold each as a dated series; here each grows at a fixed rate.
interface Benchmark {
  id: 'cpi' | 'uscpi' | 'spx' | 'ndx';
  name: string;
  en?: { name?: string };
  quote: Quote;
  annual: number;
}

const BENCHMARKS: Benchmark[] = [
  { id: 'cpi', name: 'TÜFE', en: { name: 'Turkish CPI' }, quote: 'TRY', annual: ANNUAL.CPI },
  { id: 'uscpi', name: 'ABD TÜFE', en: { name: 'US CPI' }, quote: 'USD', annual: US_CPI },
  { id: 'spx', name: 'S&P 500', quote: 'USD', annual: 0.15 },
  { id: 'ndx', name: 'Nasdaq 100', quote: 'USD', annual: 0.2 },
];

const growthOf = (b: Benchmark, years: number) => (1 + b.annual) ** years * (1 + fxOver(b.quote, years));

function totalOf(list: Holding[], p: Period) {
  let now = 0;
  let nowUsd = 0;
  let start = 0;
  let startUsd = 0;
  const shadow = new Map(BENCHMARKS.map((b) => [b.id, 0]));
  const shadowUsd = new Map(BENCHMARKS.map((b) => [b.id, 0]));
  for (const h of list) {
    const v = valueOf(h);
    const r = returnsOf(h, p);
    const years = p === 'all' ? h.held : Math.min(YEARS[p], h.held);
    const s = v / (1 + r.try);
    now += v;
    nowUsd += valueIn(h, 'USD');
    start += s;
    const sUsd = s / (USDTRY / (1 + fxOver('USD', years)));
    startUsd += sUsd;
    for (const b of BENCHMARKS) {
      shadow.set(b.id, shadow.get(b.id)! + s * growthOf(b, years));
      shadowUsd.set(b.id, shadowUsd.get(b.id)! + (sUsd * growthOf(b, years)) / (1 + fxOver('USD', years)));
    }
  }
  const benchmarks = BENCHMARKS.map((b) => {
    const worth = shadow.get(b.id)!;
    // How much more the portfolio is worth than that shadow. The same in lira or dollars, and against TÜFE it is
    // exactly the real return.
    return { ...b, ret: worth / start - 1, retUsd: shadowUsd.get(b.id)! / startUsd - 1, ahead: now / worth - 1, worth };
  });
  return {
    value: now,
    usd: nowUsd,
    returns: { try: now / start - 1, usd: nowUsd / startUsd - 1, real: now / shadow.get('cpi')! - 1, realUsd: nowUsd / shadowUsd.get('uscpi')! - 1, gain: now - start },
    gainUsd: nowUsd - startUsd,
    benchmarks,
  };
}

const LABELS: Record<string, Names> = { vadeli: { tr: '32 gün vadeli', en: '32-day deposit' } };
const AS_OF_LAG: Record<string, number> = { tefas: 1, bist: 1, alpaca: 1 };

const istanbulDay = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(ms));
const both = (f: (to: Display) => number): Money => ({ TRY: f('TRY'), USD: f('USD') });

function measuredOf(h: Holding, p: Period): Returns {
  const r = returnsOf(h, p);
  const v = valueOf(h);
  const usd = valueIn(h, 'USD');
  // Since purchase is value against cost, so the row, its cost basis and its P&L agree.
  if (p === 'all' && h.unit !== 'cash') {
    r.try = v / paidIn(h, 'TRY') - 1;
    r.usd = usd / paidIn(h, 'USD') - 1;
    r.gain = v - paidIn(h, 'TRY');
  }
  return {
    home: { ret: r.try, gain: r.gain },
    usd: { ret: r.usd, gain: usd - usd / (1 + r.usd) },
    real: { ret: r.real, gain: v - v / (1 + r.real), estimated: true },
    realUsd: { ret: r.realUsd, gain: usd - usd / (1 + r.realUsd), estimated: true },
  };
}

// The made-up portfolio in the same shape the server sends, so the screen has one code path.
export function sampleView(now = Date.now()): View {
  const today = istanbulDay(now);
  const holdings: HoldingView[] = HOLDINGS.map((h) => {
    const cash = h.unit === 'cash' && h.cls !== 'deposit';
    const quote = h.id === 'usd' || h.id === 'eur' ? FX[h.quote as 'USD' | 'EUR'] : undefined;
    return {
      id: h.id,
      ticker: h.name,
      ...(LABELS[h.id] ? { label: LABELS[h.id] } : {}),
      names: { tr: h.detail ?? '', en: h.en?.detail ?? h.detail ?? '' },
      cls: h.cls,
      unit: h.unit,
      quote: h.quote,
      qty: h.qty,
      bid: both((to) => convert(h.bid, h.quote, to)),
      ask: both((to) => convert(h.ask, h.quote, to)),
      ...(quote ? { pair: { bid: quote.bid, ask: quote.ask } } : {}),
      value: both((to) => valueIn(h, to)),
      costBasis: cash ? null : both((to) => paidIn(h, to)),
      avgCost: cash || h.cls === 'deposit' ? null : { amount: h.cost, ccy: costCcy(h) },
      firstBought: cash ? null : h.bought,
      source: h.id === 'try' ? null : h.source,
      trades: cash
        ? []
        : tradesOf(h, 'TRY').map((t, i) => ({
            id: `${h.id}-${i}`,
            day: t.day,
            kind: t.kind,
            qty: t.qty,
            price: t.price,
            ccy: costCcy(h),
            amount: { TRY: t.amount, USD: tradesOf(h, 'USD')[i].amount },
          })),
    };
  });

  const periods = {} as View['periods'];
  for (const p of PERIODS) {
    const t = totalOf(HOLDINGS, p);
    const cpi = t.benchmarks.find((b) => b.id === 'cpi')!;
    periods[p] = {
      t0: today,
      returns: {
        home: { ret: t.returns.try, gain: t.returns.gain },
        usd: { ret: t.returns.usd, gain: t.gainUsd },
        real: { ret: t.returns.real, gain: t.value - cpi.worth, estimated: true },
        realUsd: { ret: t.returns.realUsd, gain: t.usd - t.usd / (1 + t.returns.realUsd), estimated: true },
      },
      benchmarks: t.benchmarks.map((b) => ({
        id: b.id,
        names: { tr: b.name, en: b.en?.name ?? b.name },
        ret: { TRY: b.ret, USD: b.retUsd },
        ahead: b.ahead,
        estimated: b.id === 'cpi' || b.id === 'uscpi',
      })),
      holdings: Object.fromEntries(HOLDINGS.map((h) => [h.id, measuredOf(h, p)])),
    };
  }

  const value = both((to) => HOLDINGS.reduce((a, h) => a + valueIn(h, to), 0));
  return {
    today,
    sample: true,
    home: 'TRY',
    display: ['TRY', 'USD'],
    fx: { USD: FX.USD, EUR: FX.EUR },
    value,
    costBasis: both((to) => holdings.reduce((a, h) => a + (h.costBasis ?? h.value)[to], 0)),
    holdings,
    order: { classes: [], holdings: [] },
    unpriced: [],
    periods,
    sources: SOURCES.map((s) => ({
      id: s.id,
      names: { tr: s.name, en: s.en?.name ?? s.name },
      state: s.state,
      asOf: istanbulDay(now - (AS_OF_LAG[s.id] ?? 0) * 864e5),
      fetchedAt: new Date(now - s.age * 60_000).toISOString(),
      error: s.state === 'failed' ? 'No answer' : null,
    })),
  };
}
