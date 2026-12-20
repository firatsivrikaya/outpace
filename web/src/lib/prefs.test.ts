import { describe, expect, it } from 'vitest';
import { pick, storage } from './prefs.ts';

const from = (values: Record<string, string>) => (key: string) => values[key];

describe('pick', () => {
  it('takes each choice from the first source that knows it', () => {
    expect(pick(from({ lang: 'tr' }), from({ lang: 'en', period: 'ytd' }))).toEqual({ lang: 'tr', period: 'ytd', show: 'ret', figure: 'd', theme: 'system' });
  });

  it('passes over values that are not options', () => {
    expect(pick(from({ theme: 'neon', period: 'decade' }), from({ theme: 'dark' }))).toEqual({ lang: 'en', period: 'all', show: 'ret', figure: 'd', theme: 'dark' });
  });
});

describe('storage', () => {
  it('survives a browser that refuses storage', () => {
    expect(storage.get('theme')).toBeNull();
    expect(() => storage.set('theme', 'dark')).not.toThrow();
  });
});
