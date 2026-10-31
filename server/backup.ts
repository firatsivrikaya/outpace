import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Day } from './domain.ts';

const KEEP = 14;
const A_DAY = /^\d{4}-\d{2}-\d{2}$/;

// One folder a day. It gets its name only once every file is written, so a crash can't pass for a backup.
export function backUp(files: Record<string, { backup(to: string): void }>, dir: string, day: Day) {
  const done = join(dir, day);
  if (existsSync(done)) {
    return;
  }
  mkdirSync(dir, { recursive: true });
  // A crash on any day leaves a partial behind, and it holds a copy of the ledger.
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.partial'))) {
    rmSync(join(dir, name), { recursive: true });
  }
  const partial = `${done}.partial`;
  mkdirSync(partial);
  const failures: unknown[] = [];
  for (const [name, db] of Object.entries(files)) {
    // One file failing mustn't cost the others their copy. What failed is reported, and tomorrow tries again.
    try {
      db.backup(join(partial, name));
    } catch (e) {
      failures.push(e);
    }
  }
  if (failures.length === Object.keys(files).length) {
    rmSync(partial, { recursive: true });
    throw failures[0];
  }
  renameSync(partial, done);
  const days = readdirSync(dir).filter((name) => A_DAY.test(name)).sort();
  for (const old of days.slice(0, -KEEP)) {
    rmSync(join(dir, old), { recursive: true });
  }
  if (failures.length > 0) {
    throw failures[0];
  }
}
