# Outpace architecture

Outpace answers one question for every holding, every asset class and the whole portfolio: what is the money worth, and did it beat a yardstick? The yardsticks are flat lira, flat dollars, TÜFE, the S&P 500 and the Nasdaq 100. This page explains the shape that answers it and why. Two independent design candidates (pstack architect, October 2026) reached the same shape on their own, so most of it is consensus, not taste.

## Every return is a comparison with a shadow

A return is "how much more you have than a shadow portfolio". The shadow takes the same money, moved on the same days, and holds it in a series instead. `outpace()` in `server/outpace.ts` computes it:

```
ahead = v1 / (v0 · S(t1)/S(t0) + Σ fᵢ · S(t1)/S(tᵢ)) − 1
```

A yardstick is a currency plus a series. Each yardstick fixes both:

| Yardstick | Currency | Series |
|---|---|---|
| TRY return | home (TRY) | flat |
| USD return | USD | flat |
| Real return | home | home CPI (TÜFE) |
| S&P 500 | USD | SPY total return |
| Nasdaq 100 | USD | QQQ total return |

The user's profile derives the list, so a user outside Turkey changes settings, not code.

Each yardstick is measured once, in its own currency. The TRY/USD display switch changes money amounts and never a percentage. An earlier claim that a benchmark verdict is the same measured in lira or dollars only holds when bid equals ask: at bank sides the two differ by up to the spread. Fixing the currency per yardstick removes the ambiguity.

The portfolio's headline is the shadow ratio, a public-market-equivalent measure: did my money, moved when I moved it, beat X? Over a shorter window its percentage is time-weighted, with new money joining at the end of its day, so a large deposit doesn't water down what was already invested. The gain in money is the same either way. A single holding since purchase shows what brokers and tickr show: the open lots against what they cost, oldest lots sold first, fees apart. Over a shorter window it shows a time-weighted return, chained between the days money moved. The shadow ratio cannot do this job: it divides by the money still in, so a position traded in and out divides by almost nothing, and real QQQM trades showed +619.7%.

## Flows are whatever crosses the scope's boundary

The slice in `server/report.ts` treats every buy as new money. That is right only while cash is not tracked. Once the Midas import arrives, lira goes in, gets converted to dollars, buys QQQM, and pays dividends net of withholding. A buy paid from cash already in the portfolio is not new money, and neither is a conversion.

The fix is a double-entry ledger:

- A transaction is what a person or a broker did: `buy`, `sell`, `deposit`, `withdraw`, `convert`, `dividend`, `interest`, `fee`, `transfer`, `split`, `depositOpen` or `depositClose`.
- One exhaustive function, `expand(txn)`, turns it into balanced postings on accounts: `holding(broker, asset)`, `income(of)`, `expense(of)` and `external`. Cash is a holding of `CASH:USD`, valued like any other asset at a price of 1 in its own currency.
- `expand` is the only code that makes postings, and it rejects an entry that does not balance. Both candidates named an unbalanced entry as the biggest risk, so balance is a hard check at write time, not a test-only property.
- Entries are never changed in place. An edit supersedes the old entry, which gives undo and import rollback with no extra code.

A scope is the portfolio, an asset class, one asset or one broker. One rule, `inside(scope, account)`, decides what belongs to it. The flow into a scope is the value of the postings that cross its boundary on their own day:

- A dividend leaves the QQQM scope, so it counts in QQQM's return, but it stays inside the portfolio, so it is not a contribution.
- A conversion's spread is a loss, not a withdrawal.
- A manual buy of gold coins with `funding: 'external'` is a deposit and a buy in one entry.

No transaction kind needs its own branch in the return code.

## Prices are series, and a derived price is as fresh as its inputs

Every price is a dated series, and one function, `priceSpecOf(asset)`, says how each asset gets its price. The building blocks:

- `observed` is a stored point, carried forward.
- `cross` multiplies series. Gram gold is the PAXG ounce price × USDTRY ÷ 31.1035.
- `chain` turns monthly CPI changes into an index and estimates the open month.
- `totalReturn` combines raw closes and distributions.
- `accrual` values a term deposit from its terms.

Every quote carries its day, the time it was observed, an `estimated` flag and its sources. A derived price inherits these from its inputs, so gram gold is as fresh as its stalest input with no extra bookkeeping.

Benchmarks store raw closes plus dividends and splits, not adjusted closes. Providers rewrite adjusted closes backwards after every dividend, so stored adjusted points from different days would drift apart without anything failing visibly.

## Market data and ledgers live in separate files with one writer each

- `data/market.db` holds the asset catalog, price points and the fetch log, with no user column. Only the fetch scheduler writes to it.
- `data/users/<id>.db` holds one user's ledger, profile and import batches. Only that user's API handlers write to it, through `ledgers.for(user)`.

No query can forget a `WHERE user_id`, because a user's data is a separate file. Deleting an account removes one file, and a backup copies one. Single-user today means one file, `default`. `market.db` is not a cache: Grand Bazaar coin quotes and `today.xml` can never be fetched again once missed, so it is backed up like the ledgers. `backUp()` in `server/backup.ts` copies both files into a dated folder after a scheduler pass, once a day, and keeps 14 days. `OUTPACE_BACKUPS` names the folder, and `ops/outpace.service` sets it outside the repo. These copies sit on the same disk, so they cover mistakes and corrupt files, not a failed disk.

## Fetching runs on a schedule, never on a request

Each source declares when it publishes: intraday, daily after a set hour, or monthly. Each pass works out the jobs from the schedules, the fetch log and what the ledgers need (`needOf()`), and starts a minute after the previous pass ends. Adding a TEFAS fund you have never held creates a backfill job on the next tick. Writes are keyed by `(series, day)`, so a repeated or crashed job is harmless.

Freshness is computed, not stored:

- **Live** means the newest expected value is in.
- **Pending** means the next value is not due yet, for example TEFAS before its evening publication.
- **Stale** means a value is overdue.
- **Failed** means the last attempt errored.

A failed fetch writes only to the log, so the last good value stays without special code. An adapter rejects a value that is not positive, or where the ask is below the bid. A move of more than 50% against the last point is held as suspect.

## Clients receive one view document and do no maths

`GET /api/v1/view` returns everything the main screen needs in one payload:

- the holdings, and every period × scope × yardstick;
- values in both display currencies;
- source states as absolute times.

It carries an ETag built from the ledger and market versions. Switching period, display currency or return column needs no request. The client stores the last view in IndexedDB, so a phone opens at once and offline. Its age stays honest because times are absolute, not "minutes ago". Server-sent events announce changes.

Web, the installed PWA, and later Tauri and Capacitor run the same React build. The wrapped apps differ only in the server address and where the device token is kept. The device token used to pair a native app is also the route to accounts. Wire types live in one shared module, and routes sit under `/v1`, because an installed app will meet a self-hosted server of a different version.

## Assets have one id, and search folds Turkish properly

Every asset is `MARKET:SYMBOL` (see `PRODUCT.md`). The catalog is refreshed from the TEFAS fund list, BIST listings, Alpaca and BTCTurk, with the `GOLD:*` and `CASH:*` codes built in. Search matches tickers and English and Turkish names. It folds with Turkish rules: SQLite's diacritic removal does not map ı to i, so "yollari" would miss "Yolları" without it. 

## What changes in the current slice

The slice's `outpace()`, `converter()`, series lookup and feeds stay. These change, in order. `npm start` builds the web app and runs one process on port 8790, on localhost only because there is no login yet. `npm run dev` runs the API and Vite together. All six steps are done: `server/ledger.ts` holds `expand()` and `inside()`, `data/market.db` and `data/users/default.db` are separate files, `tick()` in `server/app.ts` runs every minute, and `view()` only reads. The wire types are in `shared/view.ts`. The web app polls `/api/v1/view` every minute with its ETag and falls back to the sample portfolio when no server answers or the address has `?sample`. A currency is any ISO code: `DEFAULT_PROFILE` in `server/domain.ts` names the home currency and the display currencies, conversions pivot on home, and the client builds its currency toggle from the view. Profiles are not stored yet, and TCMB is still the only FX source, so a home other than lira has no rates to use. `server/feeds/bist.ts` stores BIST closes as traded and reads bonus issues from the jump between raw and adjusted prices. Holdings and cost basis grow through splits in `server/report.ts`, because entries keep the quantities traded and prices stay raw. Crypto uses Binance daily prices in `server/feeds/crypto.ts`. A term deposit is one entry: `accrual()` values it day by day, and `expand()` posts its payout on the maturity day. Gold products are valued at their pure gold content: the PAXG ounce × USD/TRY ÷ 31.1035 × grams of gold. `quotes` in `server/feeds/alpaca.ts` keeps each stock's latest trade, chosen across Alpaca's feeds by tickr's rule so the two apps show the same price. The same file stores raw closes and dividends, `totalReturn()` reinvests each dividend at its ex-date close. Server-sent events and the IndexedDB copy for offline use are still to come.

1. Replace `report.ts`'s "every buy is a flow" with the ledger and the boundary rule. Start with hand-computed tests for buy-from-cash, a USD→TRY conversion at a broker rate, a dividend with withholding, and USD interest.
2. Measure each yardstick in its own currency.
3. Split the database into `market.db` and `users/default.db`, and move fetching from request time to the scheduler.
4. Replace `/api/report` with `/api/v1/view`, and connect the web app to it.
5. Make `Ccy` an open ISO code, and make the conversion pivot the home currency instead of TRY.
6. Store SPY and QQQ as raw closes plus distributions.

## Open questions

- Should cash positions be `CASH:USD`, with `USDTRY` only the series that prices them? Both candidates say yes: otherwise there are two ways to hold dollars. The screen can still show the pair rate next to a USD position.
- Should a manual buy default to `funding: 'external'`, or should the form require the choice? A wrong default skews every portfolio return.
- Should "since purchase" for a holding mean since the current position opened, or since the first buy ever?
- Should returns longer than a year also show annualised?
