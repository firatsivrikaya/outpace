# Roadmap

What's done, what's next, and what's parked. Each item says why it waits, so it can be picked up without re-deriving the context.

## To do

Agreed next steps, in order. Tick them off here as they land.

- [ ] **An off-machine backup,** when the owner picks where. Today's copies are on the one disk, and the ledger doesn't leave this computer without that choice. A USB drive is the simplest answer.

## To evaluate

From looking at other trackers on 2026-10-31. None is agreed yet. Each needs a decision on whether it earns its place.

- **Dividend calendar.** Dates and amounts, as Snowball and the Turkish app Temettü do. It matters more if BIST dividends grow.
- **Net worth.** A house, a car or a debt as hand-entered values, as Kubera does.
- **Interest on cash.** A balance that earns interest only counts it when it's entered as an interest entry, so the return can read low. Worth it only if a real part of the cash earns interest.
- **Price alerts.**

## Parked

- **Broker connections, social features, tax reports.** Other apps have them, but Midas offers no connection, the owner's data stays private, and Turkish tax rules are a project of their own.
- **Bank gold's spread.** The owner chose market value, so the bank's discount isn't applied.
- **Bank gold as its own row.** It adds a row and changes no answer.
- **Dealer prices for gold.** Nadir and Kapalıçarşı have no public feed. A field for typing a price would be the clean way if the gaps start to matter.
- **Importing a broker's export.** Dropped in favour of adding entries directly, so a one-off import doesn't become a feature to maintain.

## Done

- [x] Double-entry ledger with immutable entries, one file per user.
- [x] TEFAS, BIST, gold, cash, term deposits, crypto and US stocks, with splits and BIST bonus issues.
- [x] TRY, USD and real returns over six periods, and benchmarks against TÜFE, S&P 500 and Nasdaq 100.
- [x] Since-purchase returns matching a broker's, with open lots, first in first out, fees apart.
- [x] US prices that follow the session: regular, extended and overnight trades, each from the feed that has them.
- [x] Period returns count only what was held, and new money no longer waters them down. Rebuilt independently from the raw ledger, and value and profit matched in all six periods.
- [x] Cash lots, so dollars against dollars read 0%.
- [x] Set cash balance, and a sale can't exceed what was held.
- [x] Reordering classes and holdings, saved on the server.
- [x] Daily backups, 14 days kept.
- [x] Unrealized P&L on Holdings, with one shared record for every asset.
- [x] Realized P&L as a sortable statement, filtered by year or asset, with each asset's full history.
- [x] Installable on phone and desktop, with a read-only offline copy.
- [x] Target allocation by class.
- [x] Risk warnings with limits the owner sets.
- [x] Bad-price check, what moved, and yearly returns on holdings.
- [x] Gold, dollars, BIST 100 and a money market fund as benchmarks, with clickable chart lines.
- [x] One ranked list of where else the money could have gone, in place of the benchmark tiles.
- [x] The Ahead or behind chart, and yearly returns on the total.
- [x] Edit an entry, and Sell all.
- [x] Browser tests that run every form against the real app on made-up data.
- [x] Phone access through Tailscale, on the owner's own devices only.
- [x] One currency toggle for the whole page, with after-inflation figures in lira against TÜFE and in dollars against US CPI.
- [x] English and Turkish, light and dark, desktop and phone layouts, with the form and layouts checked in a real browser.
- [x] Returns rebuilt on gross same-day entries, fees read from the ledger, negative cash counted as money that arrived, and yearly rates that wait for the money to be in for a year.
- [x] `npm run verify:money`, `npm run verify:app` and `npm run restart`, with the rules in `CLAUDE.md`.
- [x] Investments, a broker-style page of every class and holding, with one label that moves through daily, weekly, since purchase and quantity.
- [x] Prices every 15 seconds for US stocks, crypto and the gold ounce, and a page that stops asking while it's hidden.
- [x] A Docker image and compose file, an MIT licence, and screenshots of the made-up portfolio.
- [x] Your own price for any holding on any day, and trades from before a source's history valued at what you paid.
- [x] A first screen that says what the app does and opens the made-up portfolio, which now has every source up to date.
- [x] An error boundary, and a saved offline copy that carries `VIEW_VERSION`.
- [x] Downloads for Windows, Mac and Linux that need nothing installed, add themselves to the app menu, start with the computer when asked, and update or quit from their own page.
- [x] Alpaca keys entered, replaced and removed in the app, with a plain word when they are missing or refused.
- [x] Search and type filter on Transactions, and Undo after removing an entry.
- [x] A Settings page for the keys, the target allocation, the warning limits and the copy itself.
