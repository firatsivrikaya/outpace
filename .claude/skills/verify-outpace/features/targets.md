# Targets

An owner sets a share for each asset class and the page says what to buy or sell to get there. Warning limits decide when `Worth knowing` speaks up.

## Sub-features

- `refuses-targets-that-miss-100` keeps nothing when the total isn't 100.
- `refuses-a-word` refuses text in a number field.
- `decimal-targets-say-what-to-trade` saves 12.5 and 87.5, then shows the server's buy and sell amounts.
- `emptying-them-removes-the-plan` removes the card.
- `warning-limits-quiet-the-note` raises the limits and the note goes.
- `sample-has-a-plan-but-no-form` shows a plan with no form on the sample.

## How to get to it (user POV)

- Open `Target allocation` and `Warning limits` in Settings. The plan's card sits above Realized P&L once targets exist.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **Refusal.** Type 40 in `TEFAS funds (%)` and choose `Save`. Run `$V run --only targets`. It says targets must add up to 100, and the server's targets stay empty.
- **Plan.** Type 12.5 and 87.5 for funds and gold, then save. Each row shows `view.allocation[].change` as `Buy` or `Sell`.
- **Limits.** Under `Warning limits`, set all three to 100 and save. The sentence about lira goes.

## Gotchas

- The form on Settings and the card on the overview have the same title. Find the form by its region.
- The form stays open after saving, so later steps keep typing into it.
