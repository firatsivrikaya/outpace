import { describe, expect, it } from 'vitest';
import { formatter } from './format.ts';
import { pctOf, STRINGS } from './i18n.ts';

const REPLACED: Record<string, string> = { sale: 'sold or sell', sales: 'sold or sells', proceeds: 'sold for', 'same money': 'all in', ledger: 'history' };

const texts = (value: unknown): string[] => {
  if (typeof value === 'string') {
    return [value];
  }
  if (typeof value === 'function') {
    return [String(value)];
  }
  return value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];
};

describe('the words the owner turned down', () => {
  it.each(Object.entries(REPLACED))('never shows "%s": say %s', (word, instead) => {
    const found = texts(STRINGS.en).filter((text) => new RegExp(`\\b${word}\\b`, 'i').test(text));
    expect(found, `use "${instead}" instead`).toEqual([]);
  });
});

describe('a Turkish percentage with its ending', () => {
  it('follows how the last digit is read', () => {
    const shares = [0.7, 0.411, 0.502, 0.293, 0.614, 0.625, 0.126, 0.417, 0.338, 0.509];
    const { pct } = formatter('tr');
    expect(shares.map((x) => pctOf(pct(x, false)))).toEqual(["%70,0'ı", "%41,1'i", "%50,2'si", "%29,3'ü", "%61,4'ü", "%62,5'i", "%12,6'sı", "%41,7'si", "%33,8'i", "%50,9'u"]);
    expect(shares.map((x) => pctOf(pct(x, false), true).split("'")[1])).toEqual(['ını', 'ini', 'sini', 'ünü', 'ünü', 'ini', 'sını', 'sini', 'ini', 'unu']);
  });
});
