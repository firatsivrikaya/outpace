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
  const partial = `${done}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  for (const [name, db] of Object.entries(files)) {
    db.backup(join(partial, name));
  }
  renameSync(partial, done);
  const days = readdirSync(dir).filter((name) => A_DAY.test(name)).sort();
  for (const old of days.slice(0, -KEEP)) {
    rmSync(join(dir, old), { recursive: true });
  }
}
