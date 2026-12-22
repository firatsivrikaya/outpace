import { describe, expect, it } from 'vitest';
import type { EntryView } from '../../../shared/view.ts';
import { find } from './find.ts';
import { formatter } from './format.ts';
import { STRINGS, type Lang } from './i18n.ts';

const base = { broker: 'manual', ccy: 'TRY' as const };
const trade = { ...base, qty: 777, price: 3, fee: 0, funding: 'cash' as const };
const entries: EntryView[] = [
  { ...trade, id: 'thy', kind: 'buy', day: '2026-01-05', asset: 'BIST:THYAO' },
  { ...trade, id: 'thy-sold', kind: 'sell', day: '2025-03-02', asset: 'BIST:THYAO' },
  { ...trade, id: 'coin', kind: 'buy', day: '2025-03-09', asset: 'GOLD:CEYREK' },
  { ...base, id: 'in', kind: 'deposit', day: '2025-03-09', amount: 5 },
  { ...base, id: 'swap', kind: 'convert', day: '2024-06-01', from: 'USD', sold: 1, bought: 40 },
];
const names = new Map([['GOLD:CEYREK', 'Çeyrek altın']]);
const ids = (text: string, kind: EntryView['kind'] | '' = '', lang: Lang = 'en') => find(entries, { text, kind }, names, STRINGS[lang], formatter(lang)).map((e) => e.id);

describe('finding an entry', () => {
  it('shows everything until something is asked for', () => {
    expect(ids('  ')).toHaveLength(entries.length);
  });

  it.each([
    ['thyao', ['thy', 'thy-sold']],
    ['thyao 2025', ['thy-sold']],
    ['buy march', ['coin']],
    ['2025-03', ['thy-sold', 'coin', 'in']],
    ['usd', ['swap']],
    ['nothing here', []],
  ])('finds %s', (text, found) => {
    expect(ids(text)).toEqual(found);
  });

  it('reads Turkish letters typed without their marks', () => {
    expect(ids('ceyrek ALTIN', '', 'tr')).toEqual(['coin']);
    expect(ids('alis', '', 'tr')).toEqual(['thy', 'coin']);
  });

  it('keeps to the chosen type', () => {
    expect(ids('thyao', 'sell')).toEqual(['thy-sold']);
    expect(ids('', 'deposit')).toEqual(['in']);
  });

  it('never matches an amount, which may be hidden on the screen', () => {
    expect(ids('777')).toEqual([]);
  });
});
