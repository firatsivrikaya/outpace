---
name: verify-money-invariants
description: Check Outpace's money invariants on the real code, on generated made-up histories. Use before finishing any change to server/ledger.ts, server/report.ts, server/outpace.ts, server/series.ts or server/money.ts, when a return, lot, cost basis, total or gain looks wrong, or for "verify the ledger", "check the invariants", "can a return go below -100%".
---

# Verify the money invariants

Outpace's numbers are worth nothing if a return can pass a total loss, money can appear from an entry, lots can drift from the quantity held, or the rows can disagree with the total. Unit tests check the histories someone wrote. This skill runs the real server functions on thousands of generated histories, plus every history up to 3 entries over a small alphabet.

No prover runs here. TypeScript has no verifier that fits, and z3, cvc5, Lean, Dafny and TLC aren't installed, so this is property-based testing with a bounded exhaustive part: a pass is strong evidence over the scope below, not a proof. Everything runs on plain Node with no dependencies and no `node_modules`.

## Does your change touch this?

Run the check if you changed anything in the coverage table, or anything these functions call.

| Check | Covers |
| --- | --- |
| E1, E2 | `server/ledger.ts`: `expand`, `need`, `grossOf` |
| R1, R1-lag | `server/report.ts`: `buildReport` (`timeWeighted`, `sinceBought`, `lotsPerYear`, `currencyMove`, `retIn`) |
| R3 | `timeWeighted`, `carriedOnDay` |
| L1, L2, L3-lag, L4 | `server/report.ts`: `positions`, `buysFirst`, `grow`, `overdrawn`, `qtyOnDay` |
| H1, H2 | `buildReport` `holdings`, `valueOnDay`; `server/money.ts`: `converter`; `server/series.ts`: `at`, `pricedDay` |
| G1, G2, G3 | `buildReport` `flowsOnKey`, `against`, `moved`; `server/ledger.ts`: `inside` |
| R2, R4, R5 | `server/outpace.ts`: `yearlyReturn`, `shadow` |

**Sync commit: `4092836`.** This is the commit at which the checks were last confirmed to describe the code. To see what has moved since:

```
git diff --stat 4092836 HEAD -- server/ledger.ts server/report.ts server/outpace.ts server/series.ts server/money.ts server/domain.ts server/entries.ts
```

Move the sync commit forward only after you confirm that the checks still describe the code at the new commit. `server/entries.ts` is in that list because `scripts/verify-invariants.ts` copies its `heldOn` and `checkHoldings` rules: it can't import them without the feeds and SQLite.

## Run it

```
node --no-warnings scripts/verify-invariants.ts
```

About 90 seconds. Node 26 runs the TypeScript directly. Same seed, same cases. Options: `--runs 1500`, `--seed 20261101`, `--only R1,L1`, `--depth 3`, `--json`.

- Exit 0: every check passes, or fails only as a known finding.
- Exit 1: a new failure. Stop and read it.

Each failure prints the reason and a shrunk history that `checkHoldings` would accept.

Then, if you changed a check or a guarded line:

```
node --no-warnings scripts/verify-invariants-mutants.ts
```

It breaks each guarantee in a throwaway copy under the system temp folder and expects the matching check to go red. `SURVIVED` means a check has gone blind. `STALE` means the mutated source line moved: update its text in `MUTANTS`.

## The invariants

| Check | Promise | Harm if broken |
| --- | --- | --- |
| E1 | Every valid entry expands, postings are finite and balance on each day they fall. | Money appears or vanishes, or a good entry is refused. |
| E2 | An entry breaking a rule of `expand` is refused. | A NaN or negative quantity reaches every total. |
| R1 | No return anywhere in a report is below -100% or not a number. | The owner sees something impossible. |
| R1-lag | The same, on an ex-date before its first post-split price. | Same, for those hours. |
| R2 | `yearlyReturn` gives null, or a rate in [-99%, 1000%] that solves its equation. | A false yearly rate. |
| R3 | At the close with no fees and never sold out, the chained return equals the price's. | A large deposit waters down a day. |
| R4 | One flow: `yearlyReturn` is the closed form, or null outside its range. | A rate no bank would give. |
| R5 | `shadow` is the money in against a flat series, and each amount grown by any other. | Every benchmark comparison is off. |
| L1 | Open lots sum to the quantity from the entries; cash lots to a positive balance; the report holds the same. | Cost basis and average cost use the wrong shares. |
| L2 | Paid equals open lot cost plus sold cost. | Realized gains are wrong. |
| L3-lag | Lots equal the report's quantity before a post-split price arrives. | A row mixes old quantity with new average cost. |
| L4 | A matured deposit has no open lot. | A dead position keeps a cost basis. |
| H1 | Holdings sum to the total, every period and display currency. | The headline disagrees with its rows. |
| H2 | The total equals quantities at the bid, added up independently. | The headline is wrong though it agrees with itself. |
| G1 | Gain is the value change less money in. | A deposit reads as profit. |
| G2 | Per-asset gains sum to the portfolio's, when every fee names an asset. | What moved doesn't explain the gain. |
| G3 | The same, with a fee that names no asset. | A fee appears nowhere in what moved. |

## Known findings

Listed in `FINDINGS` in `scripts/verify-invariants.ts`. They stay red in the output and don't fail the run. When one is fixed, delete its entry, so a return of the bug fails the run. Don't add an entry to get a run green: a new failure is a finding for the owner.

- **F1 (R1-lag):** buy 10, a 2-for-1 split on 2026-03-11 is stored, sell 15 that day, and that day's price hasn't arrived. `positions` counts the split, `qtyOnDay` doesn't yet, so the holding shows qty -5, value ₺-500 and a return of -300%. With the day's price it is 5 shares, ₺250, 0%.
- **F2 (L3-lag):** same morning, no sale. Lots hold 20 at an average cost of ₺50, and the row shows 10 at ₺100. `grow` uses `FOREVER`, `qtyOnDay` uses `pricedDay`.
- **F3 (L4):** `positions` opens a deposit's lot and never closes it. Matured deposits leave the holdings list, so no screen shows it today.
- **F4 (G3):** `{ kind: 'fee', asset: null }` lowers the portfolio's gain, and its `expense` account has no asset, so `moved` leaves it out.

## Real bug or modeling error?

- Reproduce the printed history in a `server/report.test.ts` case. If the real function gives the wrong number, it is a real bug.
- It is a modeling error if the history isn't one the app can hold (compare `checkEntry` in `server/entries.ts`) or the check's own oracle disagrees with a comment stating the intended rule. `unitsOf`, `cashOn`, `valueOn` and `moneyIn` add up the entries independently, so an intended change to the rules needs them changed too.
- A tiny difference on a huge value is float rounding. Tolerances are relative to the amounts involved, so scale them, don't widen them.

Never weaken a property to get a pass. If a change is intended, change the check and its oracle in the same commit, rerun the mutants, and move the sync commit.

## Scope

Checked: the real `expand`, `positions`, `buildReport`, `yearlyReturn`, `shadow`, `converter`, on made-up data only. Random histories have up to 14 entries over 800 days, two stocks and three currencies, every entry kind, splits, late price histories, sparse prices, negative cash and term deposits. The exhaustive part is every day-ordered history up to 3 entries over 8 entry types on 3 days that `checkHoldings` accepts, on one market with a split and a crash to near zero.

Assumed: prices and rates above zero, except that stock prices may be near zero; entries arrive sorted by day, as `transactions()` in `server/db.ts` returns them, and `positions` relies on that; the history passes `checkHoldings`.

Left out: the feeds, `screened`, `totalReturn`, `view()` and everything in the browser; `chartOf`'s series; returns above 1000% a year, which `yearlyReturn` gives as null; imports that skip `checkEntry`. R1 sets only a floor, so it says nothing about a return being too high.
