import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TURKISH_REFUSALS } from './refusals.ts';

const NOT_FOR_THE_OWNER = /^(Unknown asset|Not an order)/;

const refusals = [...readFileSync('server/entries.ts', 'utf8').matchAll(/throw new Error\((['`])(.+?)\1\)/g)]
  .map((m) => m[2].replaceAll("\\'", "'").replace(/\$\{[^}]*\}/g, 'x'))
  .filter((message) => !NOT_FOR_THE_OWNER.test(message));

describe('what the server refuses', () => {
  it('finds the messages to check', () => {
    expect(refusals.length).toBeGreaterThan(10);
  });

  it.each(refusals)('has Turkish for "%s"', (message) => {
    expect(TURKISH_REFUSALS.some(([english]) => english.test(message))).toBe(true);
  });
});
