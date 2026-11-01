# Realized P&L

What selling has made, as a total, by year and sale by sale, with one asset's whole record a click away. It stays after a position is sold out.

## Sub-features

- `total-and-years-match-the-server` matches the total and both year buttons.
- `ten-rows-then-show-all` shows 10 of 14 sales, then all, then fewer.
- `sorts-by-biggest-loss` sorts by clicking `P&L` twice on desktop, and from the `Sort` menu on a phone.
- `a-year-filters-the-list` filters by 2025, 2026 and back to all.
- `history-opens-from-a-sale` opens an asset and moves focus to its heading.
- `held-after-reads-back-to-the-buy` runs from 70 at the top to 100 at the first buy.
- `back-to-all-keeps-focus` returns focus to the menu.
- `the-menu-picks-an-asset` opens an asset from `All assets`.
- `sold-out-position-stays` keeps an asset that's no longer held.

## How to get to it (user POV)

- It's on the overview, under Holdings and Target allocation, once something has been sold.
- A ticker in the list and the `All assets` menu both open an asset.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **Sorting.** Choose `P&L` twice, or `Sort` then `Biggest loss`. Run `$V run --only realized`. The first row's P&L is −₺5, the one CCC sale.
- **Years.** Choose `2025`. One row remains. Choose `2026`. The list fills again.
- **History.** Choose `Show AAA history`. Heading `AAA` takes focus. `Show all 15` reveals the buy, and `Held after` runs 70 to 100.

## Gotchas

- On a phone most columns are hidden but still in the DOM, so read a cell by its column index.
- In Turkish `Still held` and `Held after` are both `Kalan`. Use the `dt`.
- A balance change is in the record but not in P&L.
