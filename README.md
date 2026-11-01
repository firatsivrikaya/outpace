# Outpace

A self-hosted portfolio tracker for Turkish investors. It holds TEFAS funds, BIST stocks, gold, lira, dollars, euros, term deposits, crypto and US stocks in one ledger, and shows every holding and the total in lira or in dollars, before and after inflation. It answers two questions: did the money beat inflation, and did it beat the S&P 500 and the Nasdaq 100?

How it's built: [architecture](docs/architecture.md). What it can't do and why: [limits](docs/limits.md). What's next: [roadmap](ROADMAP.md).

## Run

```sh
npm install
npm start            # builds, then serves http://localhost:8790; Ctrl+C stops it
```

There's one process, and you start it yourself. It only updates prices and takes backups while it runs, and catches up the next time it starts. Closing the terminal stops it. It listens on this computer only, because it has no login.

To open it on your phone, share it with your own devices through [Tailscale](https://tailscale.com): run `tailscale serve --bg --https=8443 8790` once, and it's at `https://<machine>.<tailnet>.ts.net:8443`, reachable only from your tailnet. Don't use `tailscale funnel`, and don't invite others to your tailnet, because anyone who can reach the app can read and change the ledger.

`npm run dev` runs the API with hot reload on port 5317, for working on the code. `npm test` runs the unit tests, and `npm run test:e2e` drives the real app in Chromium on made-up data. Both run with the typecheck and the build before every push, on this machine, through `.githooks/pre-push`, which `npm install` switches on. Nothing runs on GitHub, and a push that fails doesn't leave. Run one or the other. Add `?sample` to the address to see a made-up portfolio.

**Install it** on your phone or computer for an icon and a full-screen window. On an iPhone, open the address in Safari, tap Share, then Add to Home Screen. In Chrome, choose Install. It needs the HTTPS address above or `localhost`. No app store is involved, and new versions arrive by themselves.

The installed app keeps the last numbers it saw on that device, protected by the device's own lock. When the computer can't be reached, it still opens and shows them, with a line saying when they're from. Nothing can be saved until the computer is back.

US stocks need a free [Alpaca](https://alpaca.markets) account (paper-trading keys work). Put the keys in `.env.local`:

```sh
ALPACA_KEY_ID=...
ALPACA_SECRET_KEY=...
OUTPACE_BACKUPS=/home/you/.local/share/outpace/backups
```

Everything else works with no keys.

## Overview

The first page leads with the total value and the money you put in, so one minus the other is your gain. Below it are your return and your return after inflation. Then one ranked list answers the question that matters: if all your money had gone somewhere else on the same days, what would you have today? It covers inflation, the S&P 500, the Nasdaq 100, gold, dollars, BIST 100 and a money market fund, in money and best first, with your portfolio in its place and how far you are ahead of or behind each one. Switching currency recalculates them: in dollars, BIST 100 is the index over each day's rate, and the money market line uses US Treasury bills. Since purchase, with at least a year of history, these are yearly rates, so they read like a bank rate.

**Ahead or behind** shows how you stand against each alternative over time. The heavy line is you. A line above it means you're ahead of having put all your money there, in money, and below it means you're behind, so its right edge matches the **You vs it** column in the ranked list. On Since purchase it starts when a tenth of your money had gone in, because the months before say little. It covers inflation, the S&P 500, the Nasdaq 100, gold, dollars, BIST 100 and a money market fund, over the chosen period. Hover a line or its name to fade the others, and click to turn it on or off. On a phone, tap a name to switch its line and tap the chart to read a day. A line that's on shows its colour and value, and one that's off goes grey and draws as a faint hairline. Your choices stay on that device. Point at the chart, or use the arrow keys, and the list shows that day. Today has no chart. **Today**, **1W**, **1M**, **YTD**, **1Y** and **Since purchase** switch the period. **₺ TRY** and **$ USD** switch the whole page: in lira, after inflation means after TÜFE, and in dollars it means after US CPI. The page refreshes itself every minute.

Each benchmark answers: if the same money had gone in on the same days, what would it be worth? The S&P 500 and Nasdaq 100 are measured with SPY and QQQ, dividends reinvested, in dollars.

**Holdings** groups everything by asset class, with each class's share of the portfolio and its total. The top of the card gives your total unrealized P&L: what your open positions have made so far, on paper. Every row shows its value, its P&L in money, its return and its return after inflation, in the chosen currency. Open a row to see its results first, then the quantity, price, cost basis, average cost, first purchase date and price source, then its whole record, the same one Realized P&L shows. Cash and fund rows have an **Update** button. **What I hold** sets the balance by amount or quantity, on today or a past date. On a fund, **Price** corrects TEFAS's price for a day when it looks wrong: yours is used for that day everywhere until TEFAS's next price takes over, and **Undo** removes a correction. On a fund, both show what will happen before you save. Gold and currencies show bid, ask and spread instead of a single price when their source gives a spread. **Reorder** moves classes and holdings with up and down arrows. The order is saved on the server.

**What moved** lists the biggest changes in money over the chosen period, including anything you sold out of.

A price that jumps too far from the last one is kept out of your totals until two later prices agree, and a warning says so. A one-day typo never reaches the numbers, and a split doesn't count as a jump. Funds, BIST, gold, US stocks, crypto and the benchmarks are covered. Rates and inflation aren't.

**Worth knowing** appears when too much sits in one place: one holding above 25% of the portfolio, one class above 50%, or one currency above 60%. Dollars include US stocks and crypto, and gold counts on its own. Change the limits under **Warning limits** at the foot of the page.

**Target allocation** at the foot of the page sets the share each class should hold. Each box shows today's share, and the targets must add up to 100. A card then shows each class's share now, its target, and what to buy or sell to get there in the chosen currency, at today's values and before fees. A class within half a point reads as on target. Empty every box to remove the targets.

**Realized P&L** lists what you made or lost on what you sold, in total and by year, including positions you no longer hold. Whatever you sold is set against the oldest lots it closed, at each day's rate, with fees shown apart. Each row is one time you sold, newest first, with its date, quantity, price, what it sold for, cost basis, P&L and return. Click a column to sort by it, and click again to reverse. On a phone, **Sort** offers the same orders. Click a year to see only that year. The latest 10 rows show, and **Show all** lists the rest.

Click an underlined ticker, or pick an asset from **All assets**, to open its history. It's that asset's whole record, newest first, even if you've sold all of it: every buy and sell, every balance change, and what you held after each, with its total P&L, what you bought, what you sold and what's still held. Money taken from a fund with Set balance doesn't count as selling, so it isn't listed.

A warning appears only when a source is really behind or failing, and a holding priced by it shows the date of its last price. Waiting for an evening publication isn't a warning. The foot of the page lists every source and how fresh it is. The app is in English and Turkish, follows the device's light or dark setting, and works at phone width. Everything lives on the server, so your phone and computer show the same ledger, order, limits and screen choices.

## How returns work

- **Since purchase, one holding:** what you still hold against what it cost, first in, first out, with fees left out of the cost. This is what brokers and tickr show. A position you sold out of is forgotten. The dollar figure uses each lot's cost at that day's rate, and the after-inflation figures use the inflation level on that day.
- **Other periods, one holding or the total:** only what you actually held counts, day by day. The return is chained between the days money moved, so a large deposit or selling doesn't water it down. On a day money joins, what it lost to a fee or a dealer's premium counts against all the money at work.
- **Since purchase, the total, and the benchmarks:** compared with a shadow, the same money replayed into the yardstick from the day it arrived. With a year of history it's the yearly rate that turns the money, moved when it moved, into what it became (IRR), so a deposit made yesterday barely counts and money taken out can't inflate it. With less, it's chained like any other period.
- **Cash:** over a period it shows what its currency did. Since purchase it uses its own lots, so dollars against dollars read 0%. Lira shows no return in the TRY column.
- **Gain in money:** the total's gain is value now minus what the money would be worth at a flat yardstick. A holding's unrealized P&L is value minus cost basis.
- **After inflation:** lira against TÜFE, dollars against US CPI. Both are monthly, so daily values are spread evenly across each month. See [limits](docs/limits.md#inflation).

## Transactions

The ledger is the only source of truth. Holdings and returns are always worked out from it, never stored.

**Set balance** is the quick way to record cash or a fund you dip into: pick it, or choose **Another fund** and type a TEFAS code, type what you hold now, and the difference is recorded as money in or out on that date, never as a gain or loss. A fund takes either an amount, counted at that day's price, or a quantity of units, which is exact.

**Add a transaction** covers buys, sells, deposits, withdrawals, conversions, dividends, interest, fees and term deposits. Numbers are read the way your language writes them, so `1.234,56` works in Turkish and `1,234.56` in English, and anything else is refused. Picking an asset fills in its price for the chosen date, unless you've typed your own, and the form shows the total as you type. Assets come from search, which folds Turkish letters, so `ceyrek` finds Çeyrek, and an entry always names a real asset. Gold comes as grams, çeyrek, yarım, tam, Cumhuriyet and Ata coins, and 22-carat bracelets by the gram. A TEFAS fund or BIST stock is added by typing its code. A buy says where the money came from: cash already in the portfolio, or new money from outside. You can't sell more than what you held that day, splits included.

A **term deposit** is one entry: amount, yearly rate, withholding tax and maturity date. Interest builds daily, and the payout lands in cash on maturity by itself.

The list shows every entry. The pencil opens one in the form to change it, and the bin deletes one after asking. An edit is refused if it would leave too little for something you sold later. When you sell something you hold, **Sell all** fills in the whole quantity. Stock splits and BIST bonus issues are applied automatically, so you enter the quantities you actually traded.

## Prices

| What | Source | How often |
|---|---|---|
| TEFAS funds | TEFAS | Hourly check, published once a day in the evening |
| BIST stocks | İş Yatırım | Hourly check, daily closes |
| US stocks and ETFs | Alpaca | Latest trade every minute, chosen by the same rule as tickr; closes, dividends and splits every 5 minutes |
| Crypto | Binance USDT pairs | Every 15 minutes |
| Gold | PAXG on Binance × central bank dollar rate | Hourly |
| USD and EUR | TCMB, the central bank (bid and ask) | Every 30 minutes, published on business days |
| TÜFE | TCMB's consumer prices table | Every 6 hours, published monthly |
| US CPI | BLS, the US statistics office | Every 6 hours, published monthly |

Gold is valued at the pure gold it contains: ounce price in dollars × USD/TRY ÷ 31.1035 × grams of pure gold. That's a market value with no dealer or bank spread, so a bank or a jeweller will quote a different number.

## Back up

After the first price pass each day, the app copies the ledger and the market data into a dated folder and keeps the last 14 days. A day the app doesn't run gets no copy. Set the folder with `OUTPACE_BACKUPS`; without it, copies go to `data-backups` next to `data`.

To restore, stop the app and copy a day's `default.db` to `data/users/` and its `market.db` to `data/`.

Your data is in `data/`, which is never committed: `data/users/default.db` is the ledger and `data/market.db` is the price history.
