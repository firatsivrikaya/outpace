# Ranked list

One table answers what you'd have today if all your money had gone somewhere else on the same days, best first, with your portfolio in its place.

## Sub-features

- `best-first-with-the-gaps-right` sorts by money, has one portfolio row, and each gap equals portfolio minus that row.
- `another-period-reranks` recalculates for `1Y`.
- `dollars-swap-the-yardsticks` moves to US inflation and the dollar money market line.
- `real-ledger-agrees-with-the-server` matches every row to the server's benchmarks.

## How to get to it (user POV)

- It sits on the overview, under the two return tiles. Period and currency change it.

## Driving it with verify.ts

Preconditions: seed `ledger`. The first three steps use `?sample`.

- **Order.** Open `/?sample`. Run `$V run --only ranked-list`. Under `You'd have`, the amounts fall from top to bottom, and the row with an empty gap is `Your portfolio`.
- **Period.** Choose `1Y`. The rows change and the order and gaps still hold.
- **Currency.** Choose `$ USD`. The names change as well as the amounts.
- **Server.** Open `/?ccy=TRY&period=all`. Each benchmark with a lira worth has a row within ₺1 of `view.periods.all.benchmarks[].worth.TRY`.

## Gotchas

- Amounts have no decimals, so a gap can differ from the subtraction by ₺2 after rounding.
- On the fake feeds only three yardsticks have a price. The rest need `?sample`.
- A yardstick with no price is left out, not shown as zero.
