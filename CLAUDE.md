# Outpace

Read `README.md` for what it does, `docs/architecture.md` for how, and `DESIGN.md` before any UI work.

## Rules

| Rule | Enforced by |
|---|---|
| Real ledger data never leaves this machine: no real amounts in commits, screenshots, fixtures or replies. Check real data by counts and ratios, and use `?sample` for screenshots. | Review |
| The Midas export is private. Build fixtures from synthetic rows. | Review |
| Never print or read keys. They live in `.env.local`. | `.gitignore` |
| Every `if` and `else` body sits in braces. | Review |
| Holdings match a broker's figures: open lots, first in, first out, fees apart. | `server/report.test.ts` |
| Words the owner rejected stay off the screens. | `web/src/lib/i18n.test.ts` |
| A return is never below -100%, and postings balance. | `npm run verify:money` |
| Nothing leaves without the typecheck, both test suites and the build. | `.githooks/pre-push` |
| Raise `VIEW_VERSION` in `shared/view.ts` when a change would break a saved offline copy. | Review |
| The user runs the app by hand, so there is no service. Restart it with `npm run restart`. | `scripts/restart.sh` |

## Checking a change

- `npm run verify:app` drives every feature in a real browser, in both languages, at desktop and phone width.
- `npm run verify:money` checks the money invariants on generated ledgers.
- `npm run compare <commit>` runs a commit and the working tree on one frozen copy of `data/`, and prints counts and ratios only.

## pstack

Run `/pstack:poteto-mode` for non-trivial work, and `impeccable` for design. Many pstack skills refuse the `Skill` tool, which doesn't mean they're missing: read `SKILL.md` and follow it.

- pstack: `~/.claude/plugins/cache/cursor-plugins/pstack/<version>/skills/`
- cursor-team-kit: `~/.claude/plugins/marketplaces/cursor-plugins/cursor-team-kit/skills/`
