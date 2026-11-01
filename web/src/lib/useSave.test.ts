import { describe, expect, it } from 'vitest';
import { messageOf } from './useSave.ts';

describe('messageOf', () => {
  it('reads an error, and anything else that was thrown', () => {
    expect(messageOf(new Error('Refused'))).toBe('Refused');
    expect(messageOf('Refused')).toBe('Refused');
  });
});
