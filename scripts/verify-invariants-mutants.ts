// Proves scripts/verify-invariants.ts can fail: each mutant breaks one guarantee in a throwaway copy of the server code,
// and the check that guards it must go red. Nothing in the repo changes.
//
//   node scripts/verify-invariants-mutants.ts
//
// Exit 0: every mutant was caught. Exit 1: one survived, or its source line has moved and the edit below needs updating.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const FILES = ['server/domain.ts', 'server/ledger.ts', 'server/money.ts', 'server/outpace.ts', 'server/report.ts', 'server/series.ts', 'shared/view.ts', 'scripts/verify-invariants.ts'];

interface Mutant {
  check: string;
  what: string;
  edits: [file: string, from: string, to: string][];
}

const MUTANTS: Mutant[] = [
  { check: 'E1', what: 'a fee is added to the funding leg instead of taken off it', edits: [['server/ledger.ts', 'counter(t.funding, t.ccy, -sign * worth - t.fee)', 'counter(t.funding, t.ccy, -sign * worth + t.fee)']] },
  {
    check: 'E1',
    what: 'the balance guard is gone and a deposit pays out its tax too',
    edits: [
      ['server/ledger.ts', 'Math.abs(sum) <= 1e-9 * scale', 'true'],
      ['server/ledger.ts', 'const payout = t.amount + gross - tax;', 'const payout = t.amount + gross;'],
    ],
  },
  { check: 'E2', what: 'a buy no longer needs a positive quantity', edits: [['server/ledger.ts', 'need(t.qty > 0 && t.price >= 0 && t.fee >= 0, t,', 'need(t.price >= 0 && t.fee >= 0, t,']] },
  { check: 'R1', what: 'a total below nothing is chained as a loss', edits: [['server/report.ts', 'if (end < 0) {', 'if (false) {']] },
  { check: 'R3', what: 'a day\'s return forgets the price move once money joins', edits: [['server/report.ts', '(move * end) / (kept + cameIn * fair)', 'end / (kept + cameIn * fair)']] },
  { check: 'L1', what: 'a sale takes shares off a lot without undoing its splits', edits: [['server/report.ts', 'lot.qty -= take / k;', 'lot.qty -= take;']] },
  { check: 'L1', what: 'a day\'s sells go before its buys', edits: [['server/report.ts', 'Number(b.kind === \'buy\') - Number(a.kind === \'buy\')', 'Number(a.kind === \'buy\') - Number(b.kind === \'buy\')']] },
  { check: 'L1', what: 'an arrival no longer fills a cash overdraft', edits: [['server/report.ts', 'const filled = Math.min(p.qty, overdrawn.get(id) ?? 0);', 'const filled = 0;']] },
  { check: 'L2', what: 'the cost of a sale ignores splits', edits: [['server/report.ts', 'cost[c] += (take / k) * lot.shown[c];', 'cost[c] += take * lot.shown[c];']] },
  { check: 'H1', what: 'negative cash drops off the holdings list', edits: [['server/report.ts', '.filter((a) => Math.abs(qtyOn(a.id, t1)) >= DUST && hasPrice(a))', '.filter((a) => qtyOn(a.id, t1) >= DUST && hasPrice(a))']] },
  { check: 'H2', what: 'the total values holdings at the ask', edits: [['server/report.ts', 'sum + convert(q * quote(a, day).bid, a.quote, ccy, day);', 'sum + convert(q * quote(a, day).ask, a.quote, ccy, day);']] },
  { check: 'G1', what: 'money from outside counts as inside the portfolio', edits: [['server/ledger.ts', 'if (account.kind === \'external\') {', 'if (account.kind === \'income\') {']] },
  { check: 'G2', what: 'an asset\'s income stays out of its own scope', edits: [['server/ledger.ts', 'return scope.kind === \'all\' || account.of === scope.id;', 'return scope.kind === \'all\' || (account.kind === \'holding\' && account.of === scope.id);']] },
  { check: 'R2', what: 'the yearly rate search starts below -100%', edits: [['server/outpace.ts', 'let low = -0.99;', 'let low = -1.5;']] },
  { check: 'R4', what: 'compounding runs at twice the time', edits: [['server/outpace.ts', '(1 + rate) ** p.years', '(1 + rate) ** (p.years * 2)']] },
  { check: 'R5', what: 'the shadow portfolio stops growing a flow by its series', edits: [['server/outpace.ts', 'worth += (f.amount * end) / at(s, f.day).bid;', 'worth += f.amount;']] },
];

function run(script: string, check: string) {
  return new Promise<{ code: number | null; out: string }>((resolve) => {
    const child = spawn(process.execPath, ['--no-warnings', script, '--json', '--only', check, '--runs', '200', '--depth', '2'], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
    });
    child.on('close', (code) => resolve({ code, out }));
  });
}

async function verdict(m: Mutant) {
  const dir = mkdtempSync(join(tmpdir(), 'outpace-mutant-'));
  try {
    for (const f of FILES) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      copyFileSync(join(ROOT, f), join(dir, f));
    }
    for (const [file, from, to] of m.edits) {
      const source = readFileSync(join(dir, file), 'utf8');
      if (source.split(from).length !== 2) {
        return { m, status: 'STALE', detail: `not exactly once in ${file}: ${from}` };
      }
      writeFileSync(join(dir, file), source.replace(from, to));
    }
    const { out } = await run(join(dir, 'scripts/verify-invariants.ts'), m.check);
    const [r] = JSON.parse(out);
    return { m, status: r.status === 'FAIL' ? 'CAUGHT' : 'SURVIVED', detail: r.first?.reason ?? `${r.cases} cases` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const results = await Promise.all(MUTANTS.map(verdict));
for (const { m, status, detail } of results) {
  console.log(`${status.padEnd(8)} ${m.check.padEnd(3)} ${m.what}\n         ${String(detail).slice(0, 140)}`);
}
const missed = results.filter((r) => r.status !== 'CAUGHT');
console.log(`${results.length - missed.length} of ${results.length} mutants caught`);
process.exitCode = missed.length === 0 ? 0 : 1;
