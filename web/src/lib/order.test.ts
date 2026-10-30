import { describe, expect, it } from 'vitest';
import { moved, ordered } from './order.ts';

describe('holding order', () => {
  const id = (s: string) => s;

  it('puts placed items first and keeps new ones after them in their own order', () => {
    expect(ordered(['a', 'b', 'c', 'd'], ['c', 'a'], id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('ignores ids that are no longer held', () => {
    expect(ordered(['a', 'b'], ['gone', 'b'], id)).toEqual(['b', 'a']);
  });

  it('moves an item one place and stops at the ends', () => {
    expect(moved(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    expect(moved(['a', 'b'], 'b', 1)).toEqual(['a', 'b']);
  });
});
