# Limits

What Outpace can't do, and why. Most limits come from the free data sources it uses; the rest are deliberate. Checked on 2026-10-31.

## Prices

| What | Limit | Why |
|---|---|---|
| Gold | Market value only, no dealer or bank price. Coins and bracelets are valued at their gold content, so a coin's premium isn't counted | Neither Kapalıçarşı nor Nadir offers a public price feed. nadirgold.com lists only retail products, such as a 1 g bar about 12% above gold value. Nadir Döviz's screen runs over a private connection. |
| Gold history | From 2020-08-28 | That's as far back as PAXG goes on Binance. |
| BIST | Daily closes, no live price | No free source without an account has live or intraday BIST data. |
| TEFAS | One price a day, published in the evening | That's how funds are priced. |
| USD and EUR | Business days only; a weekend uses Friday's rate | TCMB publishes on business days. |
| Crypto | USDT pairs, with USDT treated as a dollar | Binance's most complete free history. Only eight coins are built in. |
| US stocks | Latest trade on Alpaca's free plan, which can lag | Real-time consolidated data is a paid plan. |
| Catalog of US stocks | Read from Alpaca's paper-trading address | Paper keys are refused by the live address. |

## Inflation

TÜİK and BLS each publish once a month, so a daily value doesn't exist. Outpace spreads each month's rise evenly across its days, compounding. The month not yet published is a guess: it assumes the latest monthly rise continues, and the published figure replaces it on release.

So **After inflation** over Today and 1W is mostly the plain return minus a small fixed amount. Trust it from 1M upward, and most of all over periods that end on a published month.

## Returns

- **Since purchase on the total, and every benchmark's "ahead" or "behind":** both divide by all the money in the portfolio, including money that only just arrived. A large recent deposit pulls these percentages toward zero. Single holdings don't have this problem, and neither does the total over the shorter periods. The portfolio's period figures are chained, so they measure only what was already invested.
- **Dates decide returns:** a holding entered with today's date and today's price shows no gain. Gold or cash whose real purchase date isn't known shows returns only from the date entered.
- **Sold positions:** since-purchase figures cover what you still hold. Realized gains aren't listed separately.
- **Benchmarks:** SPY and QQQ stand in for the indices, so they carry each fund's small fee and tracking gap.

## The app

| Limit | Why |
|---|---|
| Reachable only from this computer and your own Tailscale devices, and only while it runs here | There's no login, so anyone who can reach it can read and change the ledger. |
| One user | The data model allows more, one file per user, but there are no accounts. |
| Home currency is lira | TCMB is the only currency source, so another home currency has no rates. |
| After inflation in dollars starts in 2017 | BLS's keyless API answers ten years at a time. An entry older than that leaves the column empty. |
| Shows TRY and USD only | Euros can be held and valued, and show up in lira and dollars. |
| Entries can't be edited, only deleted and added again | The ledger supports corrections, but no screen does yet. |
| Not installable as an app, and doesn't work offline | Neither the install support nor the offline copy has been built. |
| Prices stop while the app is off | You start it by hand, and it catches up on the next start. |
| Backups are on the same disk | They cover mistakes and corrupt files, not a dead disk. The ledger doesn't leave this computer unless you choose to copy it. |
