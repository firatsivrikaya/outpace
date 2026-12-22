# Outpace

Did your money beat inflation? Outpace is a self-hosted portfolio tracker, built for investing from Turkey, with US stocks and crypto too. It holds TEFAS funds, BIST stocks, gold, lira, dollars, euros, term deposits, crypto and US stocks in one ledger, and shows every holding and the total in lira or in dollars, before and after inflation. It answers two questions. Did the money beat inflation? Did it beat the S&P 500 and the Nasdaq 100?

![Outpace on a desktop and a phone: the total, the return before and after inflation, and where else the same money could have gone](docs/screenshots/social-en.png)

![The chart of what your money made, beside what it would have made in inflation, the Nasdaq 100, gold and a money market fund](docs/screenshots/chart-en.png)

The screenshots show a made-up portfolio. Add `?sample` to the address to see it yourself, or choose **See a sample portfolio** on the empty first screen.

> **Outpace has no login.** Anyone who can reach it can read and change your ledger. Run it on your own computer, and reach it from your phone only through a private network such as Tailscale. Never put it on the open internet.

[Architecture](docs/architecture.md) says how it's built, [limits](docs/limits.md) says what it can't do and why, and the [roadmap](ROADMAP.md) says what's next.

## Download

Get Outpace for Windows, Mac or Linux from the [latest release](https://github.com/firatsivrikaya/outpace/releases/latest). Unzip it and double-click the launcher inside (`outpace.cmd` on Windows, `outpace.command` on Mac, `outpace.sh` on Linux). There's nothing else to install.

- **Your system will warn you the first time.** Outpace isn't signed with a paid Apple or Microsoft certificate. The release page shows how to open it anyway.
- **Windows and Linux builds are for 64-bit Intel and AMD processors.** Mac has one download for Apple silicon and one for Intel.
- **It updates itself.** Opening Outpace fetches a new version and starts it. When one arrives while Outpace is running, the page offers **Restart to update**.
- **Quit Outpace** in Settings stops it. It shows only on the computer Outpace runs on.
- **It behaves like an app.** The first run adds Outpace to the Start menu and desktop on Windows, the Applications folder on Mac and the app menu on Linux. A switch in Settings starts it with the computer.
- **Your data stays in your user folder**: `%LOCALAPPDATA%\outpace` on Windows, `~/Library/Application Support/outpace` on Mac and `~/.local/share/outpace` on Linux. US stocks need your own Alpaca keys, which you paste into the app.
- **To uninstall,** turn off the start switch, quit Outpace, then delete the Outpace shortcuts, the `outpace` folder you unzipped and the data folder above.

## Run

With [Docker](https://docs.docker.com/get-docker/), which needs nothing else installed:

```sh
git clone https://github.com/firatsivrikaya/outpace.git
cd outpace
docker compose up -d   # then open http://localhost:8790
```

It starts again by itself after a reboot. Your ledger and its backups live in Docker volumes, so they survive updates. To update, run `git pull` and then `docker compose up -d --build`. `docker compose down` stops it and keeps your data.

Outpace has no login. The compose file publishes it on this computer only, so keep it that way and use Tailscale, below, to reach it from your phone.

Or with [Node](https://nodejs.org) 26 or newer:

```sh
npm install
npm start            # builds, then serves http://localhost:8790; Ctrl+C stops it
```

Run this way, there's one process, and you start it yourself. It updates prices and takes backups only while it runs, and catches up the next time it starts. Closing the terminal stops it. It listens on this computer only, because it has no login.

`npm run restart` rebuilds and restarts the app, then waits until it answers. An app started this way keeps running after you close the terminal, and it logs to `data/app.log`.

To open it on your phone, share it with your own devices through [Tailscale](https://tailscale.com). Run `tailscale serve --bg --https=8443 8790` once, and it's at `https://<machine>.<tailnet>.ts.net:8443`, reachable only from your tailnet. Don't use `tailscale funnel`, and don't invite others to your tailnet, because anyone who can reach the app can read and change the ledger.

**Install it** on your phone or computer for an icon and a full-screen window. On an iPhone, open the address in Safari, tap Share, then Add to Home Screen. In Chrome, choose Install. It needs the HTTPS address above or `localhost`. No app store is involved, and new versions arrive by themselves.

The built app keeps the last numbers it saw on that device, in any browser and whether it's installed or not. The device's own lock protects them. When the computer can't be reached, the app still opens and shows them, with a line saying when they're from. Nothing can be saved until the computer is back.

US stocks, and the S&P 500 and Nasdaq 100 comparisons, need a free [Alpaca](https://alpaca.markets) account (paper-trading keys work). Without the keys those two comparisons are left out, and the ranked list says so. In the app, choose **Connect US stocks** under that list, or in the asset search of **Add a transaction**. Outpace checks the keys with Alpaca and keeps them in `keys.txt` in the data folder. **Settings** replaces or removes them at any time. Or put them in `.env.local` yourself. What you choose in the app wins over that file:

```sh
ALPACA_KEY_ID=...
ALPACA_SECRET_KEY=...
OUTPACE_BACKUPS=/home/you/.local/share/outpace/backups
```

Everything else works with no keys.

## Work on the code

- `npm run dev` runs the server on port 8790 and Vite on port 5317. Open port 5317. The web app updates as you edit it, and its `/api` calls go to the server. The API has no hot reload, so run `npm run dev` again after a server change. Run `npm start` or `npm run dev`, not both.
- `npm test` runs 387 unit tests.
- `npm run test:e2e` runs the browser tests, which drive the real app in Chromium on made-up data. Each file runs in parallel on one shared build.
- `npm run verify:money` checks the money invariants on generated ledgers, and `node --no-warnings scripts/verify-invariants-mutants.ts` proves those checks can fail.
- `npm run verify:app` drives every feature in a real browser, in both languages, at desktop and phone width.
- Add `?sample` to the address to see a made-up portfolio.

`npm install` switches on `.githooks/pre-push`. Before a push, on this machine, the hook runs the typecheck, the unit tests, the browser tests and the build on a clean copy of what you're pushing. Nothing runs on GitHub, and a push that fails doesn't leave. The hook skips a push to an existing branch that changes only `.md` files, and `git push --no-verify` skips it too.

The rules for changing the code are in `CLAUDE.md`, and [releasing](docs/releasing.md) says how the downloads are built and published.

## Overview

The first page leads with the total value and the money you put in, so one minus the other is your gain. Below it are your return and your return after inflation, for the chosen period. On Since purchase, once your money has been in for a year on average, both read as yearly rates, like a bank rate.

Then one ranked list answers the question that matters. If all your money had gone somewhere else on the same days, what would you have today? It covers inflation, the S&P 500, the Nasdaq 100, gold, dollars, BIST 100 and a money market fund, in money and best first, with your portfolio in its place and how far you are ahead of or behind each one. Switching currency recalculates them. In dollars, inflation is US CPI, BIST 100 is the index over each day's rate, and the money market line uses US Treasury bills.

Each benchmark answers the same question. If the same money had gone in on the same days, what would it be worth? The S&P 500 and Nasdaq 100 are measured with SPY and QQQ, dividends reinvested, in dollars.

**What moved** sits under the ranked list. It shows up to five rows, the biggest changes in money over the chosen period, including anything you sold out of. It's hidden on Since purchase.

**What your money made** shows your real gain as a heavy line, and beside it what the same money would have made in each alternative on the same days. Higher is better, and zero is the money you put in. Each point is the total so far, not that day's change. On Since purchase it starts when a tenth of your money had gone in. 1W and 1M plot each day, and longer periods each week. It covers the same seven alternatives over the chosen period. Today has no chart.

Inflation, the S&P 500 and the Nasdaq 100 start on. Gold, dollars, BIST 100 and the money market fund start off. Hover a line or its name to fade the others, and click to turn it on or off. On a phone, tap a name to switch its line and tap the chart to read a day. A line that's on shows its colour and value, and one that's off goes grey and draws as a faint hairline. Your choices stay on that device. Point at the chart, or use the arrow keys, and the list shows that day.

**Today**, **1W**, **1M**, **YTD**, **1Y** and **Since purchase** switch the period. **₺ TRY** and **$ USD** switch the whole page. In lira, after inflation means after TÜFE, and in dollars it means after US CPI. The page refreshes itself every 15 seconds while it's open, and at once when you come back to it.

**Holdings** groups everything by asset class, with each class's share of the portfolio and its total. The top of the card gives your total unrealized P&L, which is what your open positions have made so far, on paper. Every row shows its value, its P&L in money, its return and its return after inflation, in the chosen currency. Open a row to see its results first, then the quantity, price, cost basis, average cost, first purchase date and price source, then its whole record, the same one Realized P&L shows. Each buy you still hold part of shows its own P&L and return on what's left of it, first in, first out, so you can see which buy is up and which is down. Average cost follows the currency you chose. You can open as many holdings as you like.

Every row but a term deposit has an **Update** button. On cash and funds, **What I hold** sets the balance by amount or quantity, on today or a past date. On everything but cash, **Price** takes your own price for a day, when the source's looks wrong or it has none. Yours is used from that day until the source's next price, and **Undo** removes it. Both show what will happen before you save.

An entry takes any day back to 2005 and any price. Where a source's history doesn't reach, which is five years for funds, 2020 for gold, 2017 for crypto and 2016 for US stocks, a holding is worth what you traded it at until the source's first price. The same goes for anything the source can't price at all, such as an exchange-traded fund entered by its BIST code: it's worth your own price, and **Price** keeps it current.

Foreign currencies show bid, ask and spread instead of a single price. Gold has one price. **Reorder** moves classes and holdings with up and down arrows. The order is saved on the server.

A price that jumps too far from the last one is kept out of your totals until two later prices agree, and a warning says so. A one-day typo never reaches the numbers, and a split doesn't count as a jump. Funds, BIST, gold, US stocks, crypto and the benchmarks are covered. Rates and inflation aren't. A holding with no price yet stays out of every total, and a warning names it.

**Worth knowing** appears when too much sits in one place, which means one holding above 25% of the portfolio, one class above 50%, or one currency above 60%. Cash counts only towards its currency, never as a holding or a class. Dollars include US stocks and crypto, funds and BIST count as lira, and gold counts on its own. Change the limits under **Warning limits** in Settings.

**Investments**, the third page, lists what you hold the way a broker's app does. The total sits at the top, then a card for every class, each with its value, its share and its move. US stocks come first. Drag a card by its header to put the cards in your own order, and click a header to fold its card away. Each holding shows its price under its ticker, and what it made in money with the percent under it. Tap **Daily ◂▸**, or any holding's figures, to move through daily, weekly, since purchase and how many you hold. Tap the total to switch between lira and dollars. Both choices are remembered, and the currency is the same one the overview uses. On a wide screen the cards fill two columns.

**Target allocation** in Settings sets the share each class should hold. Each box shows today's share, and the targets must add up to 100. A card under Holdings on Overview then shows each class's share now, its target, and what to buy or sell to get there in the chosen currency, at today's values and before fees. A class you hold with no target counts as a target of 0, so the card says to sell it. A class within half a point reads as on target. Empty every box to remove the targets.

**Realized P&L** lists what you made or lost on what you sold, in total and by year, including positions you no longer hold. Whatever you sold is set against the oldest lots it closed, at each day's rate, with fees shown apart. Each row is one time you sold, newest first, with its date, quantity, price, what it sold for, cost basis, P&L and return. Click a column to sort by it, and click again to reverse. On a phone, **Sort** offers five orders: newest, oldest, biggest gain, biggest loss, and asset. Click a year to see only that year. The first 10 rows show, and **Show all** lists the rest.

Click an underlined ticker, or pick an asset from **All assets**, to open its history. That menu lists only assets you've sold. The history is the asset's whole record, newest first, even if you've sold all of it. It has every buy and sell, every balance change, and what you held after each, with its total P&L, what you bought, what you sold and what's still held. Money taken from a fund with Set balance doesn't count as selling. It shows in the history as a balance change with no P&L, and it stays out of the list of sales.

A warning appears only when a source is really behind or failing, and a holding priced by it shows the date of its last price. Waiting for an evening publication isn't a warning. The foot of the page lists the sources that aren't live, and **All price sources** lists every one and how fresh it is. The eye button in the top bar hides every amount, on every page, while percentages and colours stay. It's for a screen others can see, so the choice stays on that device. The app is in English and Turkish, follows the device's light or dark setting, and works at phone width. The ledger, order, limits and screen choices live on the server, so your phone and computer show the same ones. Chart lines are the exception, because each device keeps its own.

## How returns work

- **Since purchase, one holding.** What you still hold against what it cost, first in, first out, with fees left out of the cost. This is what brokers show. Anything you sold leaves this figure, and Realized P&L keeps what it made. The dollar figure uses each lot's cost at that day's rate, and the after-inflation figures use the inflation level on that day. Once the open lots have been held for a year on average, the opened row also shows a yearly rate.
- **Other periods, one holding or the total.** Only what you actually held counts, day by day. The return is chained between the days money moved, so a large deposit or a sale doesn't water it down. A day's entries stay gross, so a buy and a sell on the same day don't cancel into a small base. On a day money joins, what it lost to a fee or a dealer's premium counts against all the money at work. Fees are read from the ledger, because a price can't tell a fee from a day's move.
- **Since purchase, the total.** Once the money itself has been in for a year on average, this is the yearly rate that turns the money, moved when it moved, into what it became (IRR). A deposit made yesterday barely counts, and money taken out can't inflate it. If no single rate fits, the page shows the chained return. Until the money has been in that long, this is the gain over the most money ever in, because a chain would let small early amounts speak for the rest. A long history isn't enough. A small deposit from years ago and a large one last month still count as new money.
- **Negative cash.** Cash below zero is a deposit you haven't entered yet. On the total it counts as money that arrived when it was spent, at that day's rate, and filling it later isn't new money.
- **Benchmarks.** Each one replays the same money into the yardstick from the day it arrived, a comparison called a shadow. The ranked list and the chart show what that would be worth, in money.
- **Cash.** Over a period it shows what its currency did. Since purchase it uses its own lots, at the rate each one arrived. In its own currency it shows no return, so dollars read a dash in the USD view and lira in the TRY view.
- **Gain in money.** The total's gain is the value now, minus the value at the start of the period and the money that came in since. A holding's unrealized P&L is value minus cost basis.
- **After inflation.** Lira against TÜFE, dollars against US CPI. Both are monthly, so daily values are spread evenly across each month. See [limits](docs/limits.md#inflation).

## Settings

The fourth page holds what you set once: your Alpaca keys, the target allocation and the warning limits. A downloaded copy also has the start switch and **Quit Outpace** there. The version is at the bottom, for a problem report. The eye, the language and the theme stay in the top bar, because you may want them from any page.

## Transactions

The ledger is the only source of truth. Holdings and returns are always worked out from it, never stored.

**Set balance** is the quick way to record cash or a fund you dip into. Pick it, or choose **Another fund** and type a TEFAS code, then type what you hold now. The difference is recorded as money in or out on that date, never as a gain or loss. A fund takes either an amount, counted at that day's price, or a quantity of units, which is exact.

**Add a transaction** covers buys, sells, deposits, withdrawals, conversions, dividends, interest, fees and term deposits. Numbers are read the way your language writes them, so `1.234,56` works in Turkish and `1,234.56` in English, and anything else is refused. The asset search works with the arrow keys and Enter. Leave a form with something typed in it, and the page asks first. Picking an asset fills in its price for the chosen date, unless you've typed your own, and the form shows the total as you type.

Assets come from search, which folds Turkish letters, so `ceyrek` finds Çeyrek, and an entry always names a real asset. Gold comes as grams, çeyrek, yarım, tam, Cumhuriyet and Ata coins, and 22-carat bracelets by the gram. A TEFAS fund or BIST stock is added by typing its code. A buy says where the money came from, which is either cash already in the portfolio or new money from outside. You can't sell more than what you held that day, splits included.

A **term deposit** is one entry with an amount, a yearly rate, withholding tax and a maturity date. Interest builds daily, and the payout lands in cash on maturity by itself.

The list shows every entry. Search it by ticker, name, type or date, with as many words as you like (`thyao 2025`), or pick a type. Amounts aren't searched, and the search stays in the address, so a reload keeps it. The pencil opens an entry in the form to change it. Saving or cancelling takes you back to its row. The bin deletes one at once, and **Undo** in its place brings it back until you add or change an entry or leave the page. An edit is refused if it would leave too little for something you sold later. When you sell something you hold, **Sell all** fills in the whole quantity. Stock splits and BIST bonus issues are applied automatically, so you enter the quantities you actually traded.

## Prices

| What | Source | How often |
|---|---|---|
| TEFAS funds | TEFAS | Hourly check, published once a day in the evening |
| BIST stocks | İş Yatırım | Hourly check, daily closes |
| US stocks and ETFs | Alpaca | Latest trade every 15 seconds. Closes, dividends and splits every 5 minutes |
| Crypto | Binance USDT pairs | Every 15 seconds |
| Gold | PAXG on Binance × central bank dollar rate | Ounce every 15 seconds. The dollar rate is the central bank's, set once a day |
| USD and EUR | TCMB, the central bank (bid and ask) | Every 30 minutes, published on business days |
| TÜFE | TCMB's consumer prices table | Every 6 hours, published monthly |
| US CPI | BLS, the US statistics office | Every 6 hours, published monthly |

Gold is valued at the pure gold it contains, which is the ounce price in dollars × USD/TRY ÷ 31.1035 × grams of pure gold. That's a market value with no dealer or bank spread, so a bank or a jeweller will quote a different number. Ounce gold (`XAUUSD`, also found as ons or gold) is held in ounces and priced in dollars, straight from the ounce price.

## Back up

After the first price pass each day, the app copies the ledger and the market data into a dated folder and keeps the last 14 days. A day the app doesn't run gets no copy. Set the folder with `OUTPACE_BACKUPS`. Without it, copies go to `data-backups` next to `data`.

To restore, stop the app and copy a day's `default.db` to `data/users/` and its `market.db` to `data/`.

Your data is in `data/`, which is never committed. `data/users/default.db` is the ledger and `data/market.db` is the price history.

## Support

Outpace is free and stays free. If it's useful to you, you can [sponsor its development](https://github.com/sponsors/firatsivrikaya) on GitHub, once or monthly, or [buy me a coffee](https://buymeacoffee.com/firatsivrikaya).

## License

[MIT](LICENSE).
