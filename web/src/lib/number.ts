import type { Lang } from './i18n.ts';

const GROUPED = /^[1-9]\d{0,2}([.,]\d{3})+$/;

// What someone typed, read the way their language writes numbers: 1.234,56 in Turkish, 1,234.56 in English. Null
// when it isn't a number, so a typo can never become a zero.
export function parseNumber(text: string, lang: Lang) {
  const t = text.replace(/\s/g, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(t)) {
    return null;
  }
  const dots = t.split('.').length - 1;
  const commas = t.split(',').length - 1;
  const local = lang === 'tr' ? ',' : '.';
  let decimal: string | null;
  if (dots > 0 && commas > 0) {
    decimal = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    const whole = t.slice(0, t.lastIndexOf(decimal));
    if (whole.includes(decimal) || !GROUPED.test(whole)) {
      return null;
    }
  } else if (dots + commas === 0) {
    decimal = null;
  } else if ((dots > 1 || commas > 1 || (dots > 0 ? '.' : ',') !== local) && GROUPED.test(t)) {
    decimal = null;
  } else if (dots + commas === 1) {
    decimal = dots > 0 ? '.' : ',';
  } else {
    return null;
  }
  // In Turkish a lone dot before three digits is a thousands dot: 300.000 is three hundred thousand.
  if (decimal === '.' && lang === 'tr' && commas === 0 && GROUPED.test(t)) {
    decimal = null;
  }
  const whole = decimal === null ? t.replace(/[.,]/g, '') : t.slice(0, t.lastIndexOf(decimal)).replace(/[.,]/g, '');
  const fraction = decimal === null ? '' : t.slice(t.lastIndexOf(decimal) + 1);
  if (/[.,]/.test(fraction)) {
    return null;
  }
  return Number(`${whole || '0'}.${fraction || '0'}`);
}
