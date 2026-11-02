import type { Ccy } from '../../../shared/view.ts';
import type { Lang } from './i18n.ts';

import { parseNumber } from './number.ts';

const minus = (s: string) => s.replace('-', '−');
const priceDigits = (v: number) => (v < 1 ? 6 : v < 10_000 ? 2 : 0);

const HIDDEN = '•••••';

export function formatter(lang: Lang, masked = false) {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-GB';
  const symbol = (ccy: Ccy) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: ccy, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency')
      ?.value ?? ccy;
  const num = (v: number, digits = 0) =>
    masked ? HIDDEN : new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  const money = (v: number, ccy: Ccy, digits = 0) =>
    masked
      ? `${symbol(ccy)}${HIDDEN}`
      : minus(
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: ccy,
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(v),
    );
  // A per-unit price: more digits for cheap units such as fund shares, none for a bitcoin in lira.
  const price = (v: number, ccy: Ccy) => money(v, ccy, priceDigits(v));
  const pct = (r: number | null, signed = true) =>
    r === null
      ? '—'
      : minus(
          new Intl.NumberFormat(locale, {
            style: 'percent',
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
            signDisplay: signed ? 'exceptZero' : 'never',
          }).format(r),
        );
  // A held quantity: as many digits as it has, up to what a small crypto holding needs.
  const qty = (v: number) => (masked ? HIDDEN : new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(v));
  const gain = (v: number, ccy: Ccy) => (masked ? '' : v > 0 ? '+' : '') + money(v, ccy);
  const compact = (v: number) => (masked ? '•••' : new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(v));
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  const shortDate = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso));


  const parse = (text: string) => parseNumber(text, lang);
  // A number put back in a field, written so that parse reads it the same way.
  const editable = (v: number) => {
    const plain = v.toLocaleString('en', { useGrouping: false, maximumFractionDigits: 12 });
    return lang === 'tr' ? plain.replace('.', ',') : plain;
  };
  const dayShort = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  const moment = (ms: number) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(ms);
  return { masked, num, money, price, pct, qty, gain, compact, date, shortDate, dayShort, moment, symbol, parse, editable };
}

export type Format = ReturnType<typeof formatter>;
