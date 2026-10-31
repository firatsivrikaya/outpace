# Roadmap

What's done, what's next, and what's parked. Each item says why it waits, so it can be picked up without re-deriving the context.

## To do

Agreed next steps, in order. Tick them off here as they land.

- [ ] **Finish the design review.** The impeccable finish reviewer hasn't run, and the detector's scan of the running page gave no result.
- [ ] **An off-machine backup,** when the owner picks where. Today's copies are on the one disk, and the ledger doesn't leave this computer without that choice. A USB drive is the simplest answer.

## Ideas, not agreed

From looking at other trackers, 2026-10-31. Ordered by what they'd add here.

- **Chart of value over time** against money invested and each benchmark. Portfolio Performance charts against an index, and tickr already has a version.
- **Risk warnings:** plain rules on top of the Overview, such as one holding above a set share, or too much in one currency. Ghostfolio's X-ray does this with thresholds you set.
- **Yearly money-weighted return (IRR):** Portfolio Performance shows it beside the time-weighted figure. It would read as "+X% a year" and could replace the money-at-work percentage on Since purchase.
- **Target allocation:** set a share for each class and see what to buy or sell to get there. Portfolio Performance and Snowball both have it.
- **Dividend calendar:** dates and amounts, as Snowball and the Turkish app Temettü do. It matters more if BIST dividends grow.
- **Net worth:** a house, a car or a debt as hand-entered values, as Kubera does.

- **Fair benchmark comparison:** "ahead" and "behind" could ignore money that arrived in the last days. Today's figures are correct but pulled toward zero by recent money.
- **Interest on cash:** a yearly rate and tax on a cash balance, editable from a date because rates move, with interest added daily. Worth building for balances in a daily-interest account. Lira in a money market fund doesn't need it, because the fund's TEFAS price already carries the rate, and Set balance would need to record its correction as interest.
- **Realized gains:** a list of what each sale made, as tickr has.
- **Install as an app** on phone and desktop, and an offline copy. `PRODUCT.md` promises both.
- **Annualized returns** for periods over a year.
- **Price alerts,** only if tickr can't cover them.

## Parked

- **Broker connections, social features, tax reports:** other apps have them, but Midas offers no connection, the owner's data stays private, and Turkish tax rules are a project of their own.
- **Bad-price check:** hold back a price that jumps more than a set limit in a day, say 50%, and show the source as needing attention. Without it, a wrong but positive price goes straight into the totals. It has to allow for splits and give small coins a wider limit, and accept a new level that persists for a few days.
- **Automatic sync from tickr:** skipped because the entries are few and it would tie the two apps together. Prices already match tickr's within 0.15% in the last check.
- **Bank gold's spread:** the owner chose market value, so the bank's discount isn't applied.
- **Bank gold as its own row:** it adds a row and changes no answer.
- **Dealer prices for gold:** Nadir and Kapalıçarşı have no public feed. A field for typing a price would be the clean way if the gaps start to matter.
- **Automatic start at boot:** the owner runs the app by hand.
- **Importing a broker's export:** dropped in favour of adding entries directly, so a one-off import doesn't become a feature to maintain.

## Done

- [x] Double-entry ledger with immutable entries, one file per user.
- [x] TEFAS, BIST, gold, cash, term deposits, crypto and US stocks, with splits and BIST bonus issues.
- [x] TRY, USD and real returns over six periods, and benchmarks against TÜFE, S&P 500 and Nasdaq 100.
- [x] Since-purchase returns matching tickr: open lots, first in first out, fees apart.
- [x] US prices chosen by tickr's rule, checked against tickr's own client.
- [x] Period returns count only what was held, and new money no longer waters them down. Rebuilt independently from the raw ledger: value and profit matched in all six periods.
- [x] Cash lots, so dollars against dollars read 0%.
- [x] Set cash balance, and a sale can't exceed what was held.
- [x] Reordering classes and holdings, saved on the server.
- [x] Daily backups, 14 days kept.
- [x] Edit an entry, and Sell all.
- [x] Browser tests that run every form against the real app on made-up data.
- [x] Phone access through Tailscale, on the owner's own devices only.
- [x] One currency toggle for the whole page, with after-inflation figures in lira against TÜFE and in dollars against US CPI.
- [x] English and Turkish, light and dark, desktop and phone layouts, with the form and layouts checked in a real browser.
