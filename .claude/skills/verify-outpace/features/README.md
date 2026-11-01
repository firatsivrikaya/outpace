# Outpace verification map

This folder is the maintained list of what a user can do in Outpace and how to prove it. Read this page, then use the matching feature file as the recipe. Commands and rules are in [SKILL.md](../SKILL.md). `$V` is `node .claude/skills/verify-outpace/scripts/verify.ts`.

## Baseline preconditions

- `$V doctor` is all `ok`.
- Each journey runs on its own server, data folder and browser context, so journeys never share state.
- Seed `ledger`: 500,000 lira deposited on 2025-10-06, 100 of fund AAA and 50 of fund CCC, 14 sales across 2025 and 2026 with one loss of ₺5 on CCC, and a balance change setting AAA to 70.
- Seed `empty`: nothing at all.
- `?sample` is the made-up portfolio in the page, with eight lines in the ranked list.

## Driving conventions

- Run a feature with `$V run --only <feature>`. Add `--lang` and `--screen` to narrow it.
- Words come from `STRINGS`, so a step reads the same in both languages. Numbers typed in a step use the language's own format.
- A click on desktop is a real tap on a phone.
- A step that reads a write goes to the server directly, not through the page.

## Proof and skip reporting

- A step's proof is its line in `results.json`, plus its screenshot and accessibility tree.
- Report a path you couldn't reach with the command you tried and what was missing. Never report it as passed through another path.

## Feature entry contract

Each file has an H1, one paragraph, and these four H2s: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify.ts`, `Gotchas`. Sub-feature IDs are step names in `results.json`.

## Features

- [Overview](overview.md): total, money put in, periods, currency, what moved, theme, price sources, and choices that follow you between devices.
- [Empty ledger](empty-ledger.md): the first visit and the first entry.
- [Ranked list](ranked-list.md): what the money would be worth elsewhere, best first.
- [Chart](chart.md): value over time, by mouse, keyboard and touch.
- [Holdings](holdings.md): unrealized P&L, a holding's record, Update, price corrections and Reorder.
- [Realized P&L](realized.md): sales, years, sorting and one asset's history.
- [Targets](targets.md): target allocation and warning limits.
- [Entry forms](entry-forms.md): all nine kinds of transaction, Set balance, edit and remove.
- [Offline](offline.md): a sleeping server, a refused connection, and recovery.
- [Language](language.md): the switch, and one language per page.
- [Layout](layout.md): widths from 320px to 1920px and the phone nav.
