# Holdings

Everything held, grouped by class, with paper gains on top. A row opens to its figures and whole record, and fund and cash rows can be updated there.

## Sub-features

- `unrealized-pnl-adds-up` equals the sum of value minus cost, and class shares match.
- `a-row-opens-with-its-record` shows cost and the record, and closes again.
- `a-row-opens-by-keyboard` opens with Enter (desktop).
- `the-return-switch-changes-the-column` swaps the return column (phone).
- `update-sets-what-is-held` previews and saves a quantity.
- `a-price-can-be-corrected-and-undone` corrects a past price, then removes the correction.
- `reorder-sticks-after-reload` saves a new order on the server.
- `sample-rows-have-no-update` hides Update on the sample.

## How to get to it (user POV)

- It's on the overview, under the chart. Choose a row to open it, or `Reorder` at the top of the card.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **Update.** Open the `AAA` row and choose `Update`. Set `Enter as` to `Quantity`, type 60.5, and read the preview. Choose `Save`. Run `$V run --only holdings`. The row says `Balance set.` and the server holds 60.5.
- **Correction.** Choose `Update`, then `Price`, then a date and a price. Save and read `Price corrected.`. The server lists the correction. `Update`, then `Undo`, empties the list.
- **Reorder.** Choose `Reorder`, `Move AAA down`, `Done`, then reload. The rows keep their order.

## Gotchas

- On a phone the `Reorder` button is an icon, so find it by name, not text.
- In Turkish `Reorder` and `Sort` are both `Sırala`. Scope to the card.
- A row needs a cost basis to count towards unrealized P&L. In the view, a holding's `cost` has `kind` `cash`, which has none, or `deposit` or `position`, which carry `basis`.
- A closed row has no `Update`. Each step that saves closes the panel, so the next one opens it again.
