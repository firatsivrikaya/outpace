import type { Lang } from './i18n.ts';
import { FX, convert, type Display, type Holding } from './sample.ts';

type Ccy = 'TRY' | 'USD' | 'EUR';

// Bank quotes for the cash rows, which show their own pair rate in either display currency.
export const CASH_QUOTES: Record<string, [number, number]> = { usd: [FX.USD.bid, FX.USD.ask], eur: [FX.EUR.bid, FX.EUR.ask] };

const minus = (s: string) => s.replace('-', '−');
const priceDigits = (v: number) => (v < 1 ? 6 : v < 10_000 ? 2 : 0);

export function formatter(lang: Lang) {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-GB';
  const num = (v: number, digits = 0) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  const money = (v: number, ccy: Ccy = 'TRY', digits = 0) =>
    minus(
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: ccy,
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(v),
    );
  const pct = (r: number, signed = true) =>
    minus(
      new Intl.NumberFormat(locale, {
        style: 'percent',
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
        signDisplay: signed ? 'exceptZero' : 'never',
      }).format(r),
    );
  const gain = (v: number, ccy: 'TRY' | 'USD') => (v > 0 ? '+' : '') + money(v, ccy);
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

  function prices(h: Holding, to: Display): [string, string] {
    const quote = CASH_QUOTES[h.id];
    if (quote) {
      return [num(quote[0], 2), num(quote[1], 2)];
    }
    if (h.unit === 'cash') {
      return ['—', '—'];
    }
    const fmt = (v: number) => {
      const x = convert(v, h.quote, to);
      return money(x, to, priceDigits(x));
    };
    // A fund trades at one price a day, so it has no spread to show.
    return [fmt(h.bid), h.cls === 'fund' ? '—' : fmt(h.ask)];
  }

  // A per-unit cost or trade price, in the currency the holding is costed in.
  const cost = (h: Holding, v = h.cost) =>
    h.quote === 'TRY' || CASH_QUOTES[h.id] ? money(v, 'TRY', v < 1 ? 4 : 2) : money(v, h.quote, 2);

  return { num, money, pct, gain, date, prices, cost };
}

export type Format = ReturnType<typeof formatter>;
