# Limits

What Outpace can't do, and why. Most limits come from the free data sources it uses, and the rest are deliberate. Checked on 2026-11-02.

## Prices

| What | Limit | Why |
|---|---|---|
| Gold | Market value only, no dealer or bank price. Coins and bracelets are valued at their gold content, so a coin's premium isn't counted | Neither Kapalıçarşı nor Nadir offers a public price feed. nadirgold.com lists only retail products, such as a 1 g bar about 12% above gold value. Nadir Döviz's screen runs over a private connection. |
| Gold history | From 2020-08-28 | That's as far back as PAXG goes on Binance. |
| BIST | Daily closes, no live price | No free source without an account has live or intraday BIST data. |
| TEFAS | One price a day, published in the evening | That's how funds are priced. |
| USD and EUR | Business days only, so a weekend uses Friday's rate. A new ledger's old rates fill in 50 days a minute, so past charts and gold prices can be off for the first minutes | TCMB publishes on business days, one file per day. |
| Crypto | USDT pairs, with USDT treated as a dollar | Binance's most complete free history. Only eight coins are built in. |
| US stocks | Latest trade on Alpaca's free plan, which can lag | Real-time consolidated data is a paid plan. |
| BIST consolidations | Read from the gap between raw and adjusted prices, but no real one has been seen yet | They're rare. The rule was checked against real stocks for false alarms, and against made-up rows for the sum itself. |
| Catalog of US stocks | Read from Alpaca's paper-trading address | Paper keys are refused by the live address. |

## Inflation

TÜİK and BLS each publish once a month, so a daily value doesn't exist. Outpace spreads each month's rise evenly across its days, compounding. The month not yet published is a guess. It assumes the latest monthly rise continues, and the published figure replaces it on release.

So **After inflation** over Today and 1W is mostly the plain return minus a small fixed amount. Trust it from 1M upward, and most of all over periods that end on a published month.

## Returns

- **Since purchase on the total.** Yearly rates appear only once the money itself has been in for a year on average. Until then this is the gain over the most money ever in, so a large recent deposit pulls it toward zero. A year of history alone isn't enough, because the average weighs each amount by its size. The yearly rate also needs one rate that fits the flows, and if none does, the page shows the chained return.
- **Other periods.** Returns are chained between the days money moved, so they measure what the money did, whatever its size.
- **Prices that start late.** A holding bought before its source's history starts is worth what you traded it at until the source's first price, so its gain up to then lands on that one day. Type a price for a day in between, with Update, to spread it out. Splits from before a source's history aren't known either, so enter such a trade in today's shares. A benchmark that starts late still uses its first known price for the days before it. A rate that isn't stored yet uses the first stored rate until the archive fills in.
- **A missing deposit.** A buy from cash with no deposit before it leaves cash negative, and the negative cash row shows it. The total reads low until you enter the deposit. Percentages stay sound, because negative cash counts as money that arrived when it was spent, and entering the deposit isn't new money. One exception remains. Until the money has been in for a year, Since purchase on the total in dollars can read differently from the same buy with the deposit entered, because the gain counts the debt at today's rate, not the rate of the day it was spent. Entering the deposit removes the gap, and the chained periods have none.
- **A fee on empty cash with nothing held.** The percentage for Today to 1Y doesn't count this fee as a loss, because no money was at work to lose it. The gain in money does count it, and so does Since purchase. Once anything is held, a fee counts in the percentage too.
- **Dates decide returns.** A holding entered with today's date and today's price shows no gain. Gold or cash whose real purchase date isn't known shows returns only from the date entered.
- **Sold positions.** A holding's since-purchase figures cover what you still hold. What you made on what you sold is in Realized P&L, before fees.
- **Benchmarks.** SPY and QQQ stand in for the US indices, so they carry each fund's small fee and tracking gap. BIST 100 is the price index, so it leaves out dividends and reads a little low. No free source gives deposit rates by the day, so one money market fund, GTL, stands in for a lira deposit, and BIL, a fund of very short US Treasury bills, stands in for what idle dollars earn. Each shows only in its own currency. Gold is pure gold value, with no dealer spread.

## The app

| Limit | Why |
|---|---|
| Reachable only from this computer and your own Tailscale devices, and only while it runs here | There's no login, so anyone who can reach it can read and change the ledger. |
| One user | The data model allows more, one file per user, but there are no accounts. |
| Home currency is lira | TCMB is the only currency source, so another home currency has no rates. |
| Entries start in 2005 | No rates or inflation reach further back. An entry can't be dated after today either. |
| After inflation in dollars starts in 2017 | BLS's keyless API answers ten years at a time. An entry older than that leaves the column empty, and the same goes for a benchmark that starts after your first entry. |
| Target allocation is by class, not by holding | A class is the level people plan at. Amounts are at today's values, before fees and tax. |
| Shows TRY and USD only | Euros can be held and valued, and show up in lira and dollars. |
| Offline is read-only, and shows the last numbers this device saw | The ledger lives on the computer, so a change made elsewhere would have nothing to merge with. |
| Prices stop while the app is off | You start it by hand, and it catches up on the next start. |
| Backups are on the same disk | They cover mistakes and corrupt files, not a dead disk. The ledger doesn't leave this computer unless you choose to copy it. |
