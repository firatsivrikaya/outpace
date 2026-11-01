# Empty ledger

A new install has no numbers to show, so the overview points at the form and the transactions page opens with it.

## Sub-features

- `first-visit-leads-to-the-form` shows the empty state and goes to an open form.
- `first-deposit-is-confirmed` keeps the "Added." line on screen after the first entry.
- `first-deposit-fills-the-overview` shows the new money on the overview.

## How to get to it (user POV)

- Open the app with nothing in the ledger, then choose `Add a transaction`.

## Driving it with verify.ts

Preconditions: seed `empty`.

- **Empty state.** Run `$V run --only empty-ledger`. The heading says `No transactions yet`, and its button leads to `/transactions` with the form already open.
- **First entry.** Choose `Deposit`, type 1,000 and save. The server stores it. Half a second later the page must still say `Added.`.
- **Overview.** Choose `Overview`. The total is ₺1,000.

## Gotchas

- `first-deposit-is-confirmed` fails today: see Known failures. An earlier version of the step only waited for the line to appear, and passed or failed on timing.

## Known failures

- The form only stays open by itself while the ledger is empty, so saving the first entry closes it and takes `Added.` with it, a few hundred milliseconds after it appears. The new row in the list is the only sign that the save worked, and adding a second entry needs another click.
