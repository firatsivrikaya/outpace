#!/usr/bin/env node
// Runs one commit and the working tree on the same frozen copy of data/ and reports every number that differs, in counts
// and ratios only, because the data is real. Usage: node scripts/compare-view.mjs <commit> [renamed=old ...]
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [commit, ...renames] = process.argv.slice(2);
const renamed = Object.fromEntries(renames.map((r) => r.split('=')));
const root = resolve('.');
const dir = mkdtempSync(join(tmpdir(), 'outpace-compare-'));
chmodSync(dir, 0o700);
const old = join(dir, 'old');

const runner = `
import { writeFileSync } from 'node:fs';
const [root, data, out] = process.argv.slice(2);
const { openLedger, openMarket } = await import(root + '/server/db.ts');
const { view } = await import(root + '/server/view.ts');
const { DEFAULT_PROFILE } = await import(root + '/server/domain.ts');
writeFileSync(out, JSON.stringify(view(openMarket(data + '/market.db'), openLedger(data + '/users/default.db'), DEFAULT_PROFILE, Date.parse('2026-11-01T12:00:00Z'))));
`;

try {
  cpSync('data', join(dir, 'data'), { recursive: true, filter: (f) => !/-(wal|shm)$/.test(f) });
  execFileSync('git', ['worktree', 'add', '-q', '--detach', old, commit]);
  writeFileSync(join(dir, 'run.mjs'), runner);
  for (const [tree, out] of [[old, 'old.json'], [root, 'new.json']]) {
    execFileSync('node', ['--no-warnings', join(dir, 'run.mjs'), tree, join(dir, 'data'), join(dir, out)], { stdio: ['ignore', 'ignore', 'inherit'] });
  }
  const [a, b] = ['old.json', 'new.json'].map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  let numbers = 0;
  let different = 0;
  let worst = 0;
  const where = {};
  const walk = (x, y, path) => {
    if (typeof x === 'number' && typeof y === 'number') {
      numbers++;
      const gap = Math.abs(x - y) / (Math.abs(x) || 1);
      if (Math.abs(x - y) > 1e-9 * (1 + Math.abs(x))) {
        different++;
        worst = Math.max(worst, gap);
        const place = path.replace(/\.\d+/g, '.#').split('.').slice(0, 4).join('.');
        where[place] = (where[place] ?? 0) + 1;
      }
    } else if (x && y && typeof x === 'object' && typeof y === 'object') {
      for (const key of Object.keys(x)) {
        walk(x[key], y[renamed[key] ?? key], `${path}.${/^[A-Z]+:/.test(key) ? '<asset>' : key}`);
      }
    } else if (typeof x !== typeof y) {
      different++;
      where[`${path} (type)`] = (where[`${path} (type)`] ?? 0) + 1;
    }
  };
  walk(a, b, '');
  console.log({ numbers, different, worstRelative: worst });
  console.log(Object.entries(where).sort((p, q) => q[1] - p[1]).slice(0, 12));
} finally {
  execFileSync('git', ['worktree', 'remove', '--force', old], { stdio: 'ignore' });
  rmSync(dir, { recursive: true, force: true });
}
