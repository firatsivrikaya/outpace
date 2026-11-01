import { describe, expect, it } from 'vitest';
import { parseNumber } from './number.ts';

describe('reading a typed number', () => {
  it.each([
    ['300.000', 300000],
    ['1.234,56', 1234.56],
    ['1,5', 1.5],
    ['0,15', 0.15],
    ['0.144095', 0.144095],
    ['1.234.567', 1234567],
    ['1234,5', 1234.5],
    ['450000', 450000],
    [' 1 000 ', 1000],
  ])('Turkish %s is %d', (text, n) => {
    expect(parseNumber(text, 'tr')).toBe(n);
  });

  it.each([
    ['1,234.56', 1234.56],
    ['1,234', 1234],
    ['300,000', 300000],
    ['1.5', 1.5],
    ['1,5', 1.5],
    ['0,144', 0.144],
    ['1.234', 1.234],
  ])('English %s is %d', (text, n) => {
    expect(parseNumber(text, 'en')).toBe(n);
  });

  it.each(['', '   ', 'abc', '1,2,3', '1.2.3', '--1', '12a', '.', ',', '1.2,3', '12,345.678,9'])('refuses %j', (text) => {
    expect(parseNumber(text, 'tr')).toBeNull();
    expect(parseNumber(text, 'en')).toBeNull();
  });
});
