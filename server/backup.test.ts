import { rmSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { backUp } from './backup.ts';
import { openLedger } from './db.ts';
import type { Day, Txn } from './domain.ts';

const day = (d: string) => d as Day;
const entry: Txn = { id: 'a', day: day('2026-01-02'), broker: 'b', ccy: 'TRY', kind: 'deposit', amount: 100 };

const made: string[] = [];
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), 'outpace-backup-'));
  made.push(dir);
  return dir;
};
afterAll(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe('daily backups', () => {
  const setup = () => {
    const dir = scratch();
    const ledger = openLedger(join(dir, 'live.db'));
    ledger.record(entry);
    return { dir: join(dir, 'backups'), ledger };
  };

  it('writes a copy that opens with the same entries', () => {
    const { dir, ledger } = setup();
    backUp({ 'default.db': ledger }, dir, day('2026-01-02'));
    expect(openLedger(join(dir, '2026-01-02', 'default.db')).transactions()).toEqual([entry]);
  });

  it('keeps the first copy of a day when it runs again', () => {
    const { dir, ledger } = setup();
    backUp({ 'default.db': ledger }, dir, day('2026-01-02'));
    ledger.remove('a');
    backUp({ 'default.db': ledger }, dir, day('2026-01-02'));
    expect(openLedger(join(dir, '2026-01-02', 'default.db')).transactions()).toEqual([entry]);
  });

  it('keeps the newest 14 days and leaves anything else in the folder alone', () => {
    const { dir, ledger } = setup();
    mkdirSync(join(dir, 'keep-me'), { recursive: true });
    for (let d = 1; d <= 16; d++) {
      backUp({ 'default.db': ledger }, dir, day(`2026-01-${String(d).padStart(2, '0')}`));
    }
    const left = readdirSync(dir).sort();
    expect(left).toHaveLength(15);
    expect(left[0]).toBe('2026-01-03');
    expect(left).toContain('keep-me');
  });

  it('keeps the ledger copy when the market file can\'t be copied, and says so', () => {
    const { dir, ledger } = setup();
    const broken = { backup: () => { throw new Error('market failed'); } };
    expect(() => backUp({ 'default.db': ledger, 'market.db': broken }, dir, day('2026-01-02'))).toThrow('market failed');
    expect(openLedger(join(dir, '2026-01-02', 'default.db')).transactions()).toEqual([entry]);
  });

  it('clears a partial folder left by a crash on an earlier day', () => {
    const { dir, ledger } = setup();
    mkdirSync(join(dir, '2026-01-01.partial'), { recursive: true });
    backUp({ 'default.db': ledger }, dir, day('2026-01-02'));
    expect(readdirSync(dir)).toEqual(['2026-01-02']);
  });
});
