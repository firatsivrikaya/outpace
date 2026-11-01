import { describe, expect, it } from 'vitest';
import { STRINGS } from './i18n.ts';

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
