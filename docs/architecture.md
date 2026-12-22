# Architecture

Outpace as of December 2026. This page covers the structure, the runtime model, failure behaviour, the trust boundary and the decisions behind them, then each part in detail. What the app does is in the [README](../README.md), what it can't do is in [limits](limits.md), and what's next is in the [roadmap](../ROADMAP.md).

## System context

A self-hosted, single-user portfolio tracker, built for investing from Turkey, with US stocks and crypto too. It answers one question for every holding and for the whole portfolio. What is the money worth, and did it beat a yardstick? The yardsticks are flat lira, flat dollars, TÜFE, US CPI, the S&P 500, the Nasdaq 100, gold, BIST 100 and a money market fund in each currency.

About 9,800 lines of TypeScript plus 387 unit tests and 108 browser tests, in three parts:

- **Server** (`server/`). Node with its built-in SQLite. It holds the ledger, fetches prices and computes every number.
- **Web app** (`web/`). React, built by Vite, with shadcn/ui on Tailwind. It shows what the server computed and does no finance of its own.
- **Wire types** (`shared/view.ts`). The one module both sides import. It also holds `Txn`, and `EntryView` is derived from it.

Outside sources are TEFAS, İş Yatırım, Binance, TCMB (rates and TÜFE), BLS (US CPI) and Alpaca. Only Alpaca needs keys. The ledger never goes to any of them. Alpaca and Binance receive tickers, never quantities or amounts.

## Runtime topology

`npm start` runs `vite build`, then one Node process on `127.0.0.1:8790`. That process serves the API, serves the built app from `dist/`, and runs the price scheduler. There are no other services.

`npm run restart` (`scripts/restart.sh`) stops that process, starts `npm start` detached from the terminal with its log in `data/app.log`, and waits up to two minutes for the view to answer.

`npm run dev` (`server/dev.ts`) runs the same server on port 8790 plus Vite on port 5317. Vite sends `/api` to the server. The web app updates as it's edited, and the server doesn't. Don't run `npm start` and `npm run dev` together, because the second server can't bind the port.

If the port is taken, the server exits instead of staying alive with a scheduler and no way in.

## Core abstractions

| Abstraction | Where | What it is |
|---|---|---|
| `Txn` | `shared/view.ts` | What a person or broker did. It's a `buy`, `sell`, `deposit`, `withdraw`, `convert`, `dividend`, `interest`, `fee` or `depositOpen`, parsed at the boundary by `parseTxn`. |
| `Posting` | `server/ledger.ts` | One balanced leg of a transaction, on a `holding`, `income`, `expense` or `external` account. Only `expand()` makes them. |
| `Scope` | `server/ledger.ts` | An `AssetId` for one asset, a list of them for an asset class, or `null` for the whole portfolio. `inside()` says which accounts belong to it. |
| `Series` | `server/series.ts` | Dated points read with `at()`. `step` carries the last point forward, and `cpi` interpolates. |
| `Convert` | `server/money.ts` | Currency conversion at bank sides, always through the home currency. |
| `Feed` | `server/feeds/feed.ts` | One outside source. It says how long a fetch stays good, how far it may lag, what it still needs, and how to pull. |
| `Asset` | `server/domain.ts` | `MARKET:SYMBOL`, with a unit, a quote currency, names and a price series. |
| `Ccy` | `shared/view.ts` | One of `CCYS`, the currencies Outpace has rates for. `parseCcy` checks membership at the boundary. |
| `Position` | `server/positions.ts` | One asset's trades, sales, open lots and what they cost. |
| `DayMoney` | `server/returns.ts` | What one day did to the money at work, which `dayReturn()` turns into that day's return. |
| `View` | `shared/view.ts` | Everything the screens show, every period at once, already computed. A holding's `cost` is one union of `cash`, `deposit` and `position`, and a risk's `kind` says what its `what` is. |

### Every return is a comparison with a shadow

The shadow takes the same money, moved on the same days, and holds it in a series instead. `shadow()` in `server/outpace.ts` computes it:

```
worth = v0 · S(t1)/S(t0) + Σ fᵢ · S(t1)/S(tᵢ)
gain against the yardstick = v1 − worth
```

A yardstick is a currency plus a series:

| Yardstick | Currency | Series |
|---|---|---|
| TRY return | home (TRY) | flat |
| USD return | USD | flat |
| TRY after inflation | home | TÜFE |
| USD after inflation | USD | US CPI |
| S&P 500 | USD | SPY total return |
| Nasdaq 100 | USD | QQQ total return |
| Gold | home | Pure gold value |
| Dollars | USD | flat |
| BIST 100 | home | Price index |
| Money market | home | GTL fund price |
| Dollar money market | USD | BIL total return |

The return yardsticks are each measured in their own currency. Each benchmark's shadow is measured in the benchmark's own currency, then shown in either display currency at each day's rate, so BIST 100 in dollars is the index over the dollar rate. Idle money has one benchmark per currency, the GTL fund in lira and BIL, very short US Treasury bills, in dollars.

A benchmark exposes three things. `worth` is its shadow, which the ranked list and the chart show. `ret` is what the yardstick itself did from the start of the window. `retPerYear` is the yearly rate that turns the money into `worth`, and it exists only on Since purchase once the money has been in for a year on average. How far ahead or behind you are is never stored, because the screens subtract `worth` from the value.

### Five ways to measure a return

`buildReport()` in `server/report.ts` picks one per scope and period. The shadow alone can't do every job.

| Scope and period | Method | Why |
|---|---|---|
| Total, since purchase, money in for a year on average | `yearlyReturn` | Answers "did my money, moved when I moved it, beat X?" |
| Total, since purchase, until then | `gainOnMostAtWork`, the gain over the most money ever in | A chain would let small early amounts speak for the rest. |
| Holding or class, since purchase | `sinceBought`, open lots against cost | What brokers show. The shadow divides by the money still in, so a position traded in and out divides by almost nothing. Real trades read far too high. |
| Holding, class or total, shorter period | `timeWeighted` | The same reason, and a large deposit otherwise waters down what was already invested. |
| Cash, shorter period | `currencyMove` | A balance that passes through zero has nothing to compound. A class of cash weighs each currency's move by what it's worth now. |

A class is measured over the holdings it has now, as one pot, so its return is never an average of its rows. Since purchase it counts only holdings with open lots, because a cash balance below zero is a missing deposit, not a purchase.

Today is measured from the day before the last day a held stock or fund has a price (`lastPricedDay()`), so it never reads a flat zero overnight or over a weekend. Crypto, gold, cash and deposits don't count, because they have a price every day, weekends included. The view carries that day as `lastClose` when it isn't today, and the labels name it.

`inForAYear()` decides when a yearly rate may show. It weighs each amount that came in by how long ago it arrived, and it needs that average to reach a year. A long history with most of the money arriving last month doesn't pass. A holding uses the same test on its open lots, and `lotsPerYear()` gives its yearly rate from them. `yearlyReturn()` returns null when no single rate fits, and then the page shows the chained return.

The total's `ret` is `timeWeighted()` in every period, except on Since purchase before the year is up. Once the year is up, `ret` stays chained and `perYear` carries the yearly rate, and the page shows `perYear` when it isn't null. `v1 / worth − 1` was the first form. It divides by what's left, so taking out three quarters of a portfolio turned a true 20% into 200%.

`timeWeighted` chains the days between flows, with marks at `day − 1` and `day`. Three rules decide what a day's money is:

- **Same-day entries stay gross.** Each entry nets to one amount, and a day's entries add up as money in and money out separately, so a same-day buy and sell don't cancel into a small base.
- **Fees are read from the ledger.** A price can't tell a fee from a day's move, so `movesOf()` takes them from the `expense` postings of entries that brought money in.
- **Negative cash counts as money that arrived when it was spent.** It's a deposit not entered yet. On the total, what cash owes is added to the value and treated as money in on the day it appears, and filling it isn't new money. A loss can't be made out of money that was never there. `depositsMissedBetween()` counts the new debt in each cash's own currency and converts it once, at that day's rate, so a move in the rate doesn't read as money arriving.

`dayReturn()` in `server/returns.ts` then works out one day. With no money coming in, it's the closing money over the opening money. On a day money comes in, the return is what yesterday's holdings did at today's prices, so a large deposit doesn't water it down. New money that paid anywhere between the old price and the close paid a fair price. That range is always tested in the home currency, in `inHome`, so a rate move can't put one price inside it in lira and outside it in dollars. What it lost beyond that, and its fee, is charged against all the money at work, so a day can't lose more than everything. With nothing at work yet, the day's return is the closing money over the new money, and a step with no money to measure is skipped. The gain in money is always `v1 − worth`, so it's the same whichever percentage is shown.

### Flows are whatever crosses the scope's boundary

- A dividend leaves the QQQM scope, so it counts in QQQM's return. It stays inside the portfolio, so it isn't new money.
- A conversion's spread is a loss, not a withdrawal.
- A buy with `funding: 'external'` is a deposit and a buy in one entry.

No transaction kind has its own branch in the return code.

### Lots

`positions()` in `server/positions.ts` walks the ledger first in, first out. A day's buys sort before its sells, and fees stay out of cost. A sold-out position has no open lots, and its sales stay in `sales`, which `view()` turns into Realized P&L. Cash keeps lots too, built from its postings. Interest arrives at zero cost, so it shows as a return. A balance that dips below zero is tracked, and the next arrival fills that hole before it becomes a lot.

Splits are never stored in entries. Entries keep the quantities traded and prices stay raw, and `grownBy()` scales a quantity between two days. In the report, a split counts from the first price after it, because New York opens hours after Istanbul's day starts, and doubling the shares against the old price would double the value until then.

## Concurrency

Node runs one thread, and `node:sqlite` is synchronous, so a request never sees a half-applied write.

`scheduler()` in `server/schedule.ts` never overlaps itself. A pass starts 15 seconds after the last one ends, or at once after a new, edited or removed entry, a set balance, or a price correction set or cleared. Saving the order, limits, targets or screen choices doesn't start one. A write during a pass sets a flag, and one more pass follows. Feeds in a pass run in parallel, but they write different series.

The scheduler writes most market prices. `fetchPrices()` in `server/schedule.ts` is the one exception. `GET /api/v1/price` and `POST /api/v1/balance` call it when a form asks for a price nothing has stored yet. Writes are keyed by series and day, so it can't clash with a pass. API handlers also add an asset to `market.db` the first time a TEFAS or BIST code is used. Only API handlers write to the ledger. The market store keeps each price series in memory after its first read, frozen, and drops it when `putPoints` writes that series, so a view reads the database only for what changed.

## Consistency and failure

- **Balance is enforced at write time.** `record()` runs `expand()`, which refuses an entry whose postings don't sum to zero.
- **Entries are immutable.** An edit supersedes the old row. A removal is a tombstone row with body `null`. Both queries and history stay simple, and an entry can come back.
- **Holdings are derived.** Nothing computed is stored, so a fixed calculation corrects every past figure at once.
- **Writes are keyed by `(series, day)`,** so a repeated or crashed fetch is harmless.
- **A failed fetch only logs.** The last good value stays, and the source shows as failed. Each market write is all or nothing. Parsers reject values that aren't positive, and rates whose ask is below the bid. `screened()` in `server/series.ts` keeps a price that jumps past its limit out of the totals and the benchmarks until two later prices agree, at read time, so nothing stored changes. One fund or stock failing doesn't stop the rest of its source.
- **Freshness is computed,** by `stateOf()` in `feed.ts`:

| State | Meaning |
|---|---|
| Live | The newest point is within the source's allowed lag. |
| Pending | The fetch works, but the newest point is older than that, for example before an evening publication. |
| Stale | No good fetch for three times the source's TTL, or a newest point more than ten days past the allowed lag. |
| Failed | The last attempt errored, or nothing has ever been fetched. |

- **The server has no fallback.** Before the first scheduler pass the view answers 503 and the client retries, and the same happens when a new entry needs a rate that hasn't arrived. When the server is down the screen says so, or the built app shows its saved copy and says how old it is. The made-up portfolio only appears with `?sample`.
- **A saved copy carries a version.** `VIEW_VERSION` in `shared/view.ts` goes up when a change to `View` would break a saved copy. A device holding a copy of another version doesn't draw it, and waits for the server.
- **A crash in the web app doesn't blank the page.** `Crash.tsx` is the error boundary around the app. It says the data is safe and offers a reload.
- **A write can't hang.** The client gives a write 10 seconds, then says nothing was saved.
- **Backups don't pass off a crash as a copy.** `backUp()` writes to `<day>.partial` with `VACUUM INTO`, and it renames the folder only once every file has copied. One file failing doesn't cost the other its copy. The partial stays, the error goes to the log, and the next pass deletes it and tries every file again. Running again on a day that has a finished folder changes nothing.

## Trust boundary

The server binds to `127.0.0.1` because there is no login. Anything that can reach the port can read and change the ledger, except a page in a browser. Requests with another site's `Origin`, or a `Host` that isn't this machine or a `*.ts.net` name, are refused. Phones reach it through `tailscale serve`, which stays inside the owner's tailnet. Opening it to anyone else needs a login first.

External input is parsed at the edge, with `parseTxn`, `parseDay` and `parseCcy` for requests, one parser per feed for responses, and one parser per stored preference. Inside those, code trusts its types. Static files are served only from `dist/`.

A built app keeps the last view and entries in its browser storage, so those figures sit on the device under its own lock, whether it's installed or not.

Keys live in `.env.local`, which is gitignored, along with `data/`. Keys entered on the screen go to `keys.txt` in the data folder, readable by its owner only, after Alpaca has accepted them. `keys.txt` holds the last choice made on the screen, so it wins over `.env.local`, and removing keys that were given by hand leaves a `keys.txt` that says there are none. The page can send, replace and remove keys and ask what state they're in, but never reads them back, and they stay out of the databases and their backups. Real ledger data never goes into fixtures, commits or screenshots. Tests use made-up rows.

## Key flows

### Adding a transaction

1. The form posts to `/api/v1/entries`. Assets come from search, so the id is real.
2. `addEntry()` parses it, which refuses a currency with no rates, and `checkEntry()` refuses a date outside 2005 to today and anything that leaves a sale short, splits included. Only then is a TEFAS or BIST asset created.
3. `record()` checks the balance and stores it.
4. The server starts a scheduler pass at once. `needOf()` sees any new fund, stock or date, and feeds backfill what's missing.
5. The client reloads the view, retrying on a 503 until the rates are in.

### Showing the overview

The client fetches `/api/v1/view` every 15 seconds with its ETag while the page is visible, stops while it's hidden, and fetches at once when it's shown again. `view()` reads only what's stored, so a slow source can't delay a request. It builds each price series with the user's own prices passed into `pricing(a).build`, and `marketOf()` puts the user's trade prices before the source's first point, so a holding older than its source's history is worth what was paid for it, runs `buildReport()` once per period and folds the results into one document. The ETag is a hash of that document, because the view holds only absolute times. Source fetch times are part of it, so in practice it changes with each pass, and a 304 only comes between passes.

Switching period, currency or column needs no request.

### A scheduler pass

`tick()` works out `needOf()` from the ledgers, then calls `refresh()` on every feed. A feed runs when its TTL has passed (`LIVE_TTL`, 15 seconds, for US quotes, crypto and the gold ounce, whose open daily candle is the latest price), or whenever `wants()` says the ledger needs points it doesn't have. After a failure it always waits a minute. `backUp()` then runs after every pass, and does its work on the first pass of a day that has no finished copy.

## Checking a change

| Check | What it does |
|---|---|
| `npm test` | 387 unit tests with Vitest. |
| `npm run test:e2e` | Browser tests, driving the real app in Chromium on made-up data with fake feeds. Files run in parallel on one build from `e2e/build.ts`, and each test gets its own server from `e2e/app.ts`. |
| `npm run verify:money` | `scripts/verify-invariants.ts` checks the money invariants on generated ledgers. A return never goes below -100%, and postings balance. |
| `node --no-warnings scripts/verify-invariants-mutants.ts` | Breaks each guarantee in a throwaway copy of the code, and expects the check that guards it to go red. |
| `npm run verify:app` | `.claude/skills/verify-outpace/scripts/verify.ts` drives every feature in a real browser, in both languages, at desktop and phone width. |
| `.githooks/pre-push` | Runs the typecheck, the unit tests, the browser tests and the build on a clean copy of the pushed commit. It skips a push to an existing branch that changes only `.md` files. `git push --no-verify` also skips it. |

`CLAUDE.md` lists the rules for changing the code and what enforces each one.

## Decisions

| Decision | Why |
|---|---|
| Double-entry ledger | A buy from existing cash isn't new money and a conversion isn't a withdrawal. The boundary rule handles both without special cases. |
| Lots for holdings, not the shadow | The numbers must match brokers. The user's own broker figures disproved the alternative. |
| Raw closes plus dividends and splits, not adjusted closes | Providers rewrite adjusted closes after every dividend, so stored points from different days would drift apart silently. |
| Market data and ledgers in separate files | No query can forget a `WHERE user_id`. Removing a user removes a file. |
| The overview never fetches | A flaky Turkish source can't slow the screen. Only a price form waits on a source, and only for a price nothing has stored. |
| Clients do no maths | The web app and any later client can't disagree, and one payload serves every period. |
| Gold from PAXG × the central bank rate | Both are sources the owner can name. Truncgil was removed because it couldn't be vouched for, and Nadir has no public feed. |
| US prices follow the session | The feed that has real trades leads at each time of day, so the price matches what a broker shows. |
| Cash has no cost basis on screen | Holding a currency isn't an investment. Its value is its cost in its own currency. |
| Reordering by arrows, not dragging | It works the same with a finger, a mouse and a keyboard. |
| The app is started by hand | The owner's choice, so backups run after the first pass of each day it's on. |
| Installable as a PWA, not a native app | One user doesn't justify a second codebase, a developer account and store review to show the same screens. |
| A hand-written service worker | About 130 lines is easier to trust with money figures than a caching library. |
| Offline is read-only | The ledger lives on the computer, so a change made elsewhere would have nothing to merge with. |
| Every weekday's rate is stored | Carrying the last stored rate across a gap put charts and gold prices months out of date. |

## Known risks

- Until the money has been in for a year on average, Since purchase on the total is pulled toward zero by recent money. See [limits](limits.md#returns).
- TEFAS, TCMB and İş Yatırım are public pages, not contracted APIs, and can change without notice. A change shows up as a failed source, not a wrong price, as long as the parser rejects the new shape.
- Reads of the ledger order a day's entries by when they were recorded, so an edit moves an entry to the end of its day.
- Backups share one disk with the live data.
- Profiles aren't stored. `DEFAULT_PROFILE` applies, and a home other than lira has no rates to use.

## Subsystems

### Server modules

`entries.ts` holds every rule for changing the ledger, and the parser of each stored preference. `pricing.ts` says how each asset gets its price. `schedule.ts` runs the feeds and the pass loop. `view.ts` builds the screen document and only reads. `report.ts` and `outpace.ts` compute the reports, `positions.ts` holds lots and splits, `benchmarks.ts` holds the yardstick rows and the chart, and `returns.ts` holds `dayReturn()`, the one pure formula for a day's return. `risks.ts` holds the warnings and target allocation. `backup.ts` writes the daily copies, `search.ts` finds assets, and `index.ts` is the HTTP layer.

### Ledger (`server/ledger.ts`, `server/domain.ts`)

`expand()` is one exhaustive switch. Legs may carry their own day, which is how a term deposit posts its payout on maturity from a single entry. `accrual()` values a deposit each day, as simple interest on actual/365, after tax.

### Reports (`server/report.ts`, `server/positions.ts`, `server/benchmarks.ts`, `server/outpace.ts`, `server/returns.ts`)

`windowOf()` turns a period into its start day. `buildReport()` returns the returns, benchmarks, holdings, what moved and the chart for one period. `positions()` returns lots, cost, trades, sales and first purchase dates. `benchmarkRows()` gives each yardstick's worth and return, and `chartOf()` has a point a day on 1W and 1M, a point a week on longer periods, and nothing on Today.

### Feeds (`server/feeds/`)

| File | Feeds | Notes |
|---|---|---|
| `tefas.ts` | `tefas` | At most 60 months per request. Dated by the newest fund, so a closed one can't make the source look behind. |
| `bist.ts` | `bist` | Raw closes from İş Yatırım. Rows are sorted first, because they can arrive out of date order. A jump of 1.1× or more between raw and adjusted prices is stored as a bonus issue, and the same jump the other way as a consolidation. |
| `crypto.ts` | `crypto` | Binance daily USDT pairs. |
| `gold.ts` | `binance` | PAXG ounce. `goldSeries()` and `PURE_GRAMS` derive each product. |
| `tcmb.ts` | `tcmb` | `today.xml` plus the daily archive. It covers the ledger's days, then every weekday since the oldest known day, 50 requests a pull. Days with no rate are skipped. |
| `cpi.ts` | `cpi`, `uscpi` | TCMB's monthly table chained into an index, and BLS's CPI-U index. Each month's level lands on the 1st of the next month. |
| `alpaca.ts` | `alpaca`, `catalog`, `quotes` | Closes, dividends and splits, the whole asset list, and the latest trade. `feedsAt()` and `latestPrice()` choose the trade by time of day. |

`PRICES` in `server/pricing.ts` says how each asset's series is assembled and which source's age it shows. A US stock is its closes up to yesterday, then the latest trade.

### Storage (`server/db.ts`)

- `data/market.db` holds assets, points, misses (days a source has no value for) and the source log.
- `data/users/default.db` holds entries and prefs. Prefs are the overview order, warning limits, target allocation, screen choices and the user's own prices. Corrections stay in the ledger file because the scheduler rewrites market prices. `pref(key, parse, fallback)` reads each one through its parser, and a stored value that no longer parses reads as the fallback, so it can't take the view down.

### API (`server/index.ts`)

| Route | Does |
|---|---|
| `GET /api/v1/view` | The overview document, with ETag |
| `GET /api/v1/assets?q=` | Search, folded with Turkish rules, because SQLite's own folding doesn't map ı to i |
| `GET`, `POST /api/v1/entries` | List and add entries |
| `PUT /api/v1/entries/:id` | Supersede an entry with an edited one |
| `DELETE /api/v1/entries/:id` | Tombstone an entry |
| `POST /api/v1/entries/:id/restore` | Lifts the tombstone, if the entry still fits the ledger |
| `POST /api/v1/balance` | Set balance. Records the difference as a deposit or withdrawal for cash, and as a buy or sell with outside money for a fund. Fetches the day's price first if it isn't stored |
| `PUT /api/v1/order` | Saves the order of the overview, and the order and folded state of the Investments cards |
| `PUT /api/v1/limits` | Saves the warning limits |
| `PUT /api/v1/targets` | Saves the target allocation, which must add up to 100 or be empty |
| `PUT /api/v1/ui` | Saves screen choices so other devices pick them up |
| `GET /api/v1/running`, `POST /api/v1/quit`, `POST /api/v1/restart` | Stopping and updating a downloaded copy. See [releasing](releasing.md#stopping-and-updating-from-the-page) |
| `GET`, `PUT`, `DELETE /api/v1/alpaca` | Whether the Alpaca keys are missing, in use or refused, saves new ones once Alpaca accepts them, and removes them |
| `GET`, `PUT`, `DELETE /api/v1/price` | Reads an asset's price on a day, fetching it if it isn't stored, and sets or clears the user's own price for it |
| `GET /api/v1/sellable` | Reads the most that can be sold on a day without leaving a later sale short, which Sell all fills in |
| `GET /api/v1/held` | Reads how much of an asset the ledger holds at the end of a day, the amount a Set balance on that day replaces |

Routes sit under `/v1`, because a later installed client could meet a server of a different version.

### Web app (`web/src/`)

`App.tsx` holds routing and the top bar, `Overview.tsx` the overview page, `Race.tsx` the ranked list, `Chart.tsx` the gain chart and its list of lines, `Holdings.tsx` the table and reorder mode, `UpdatePanel.tsx` the row's update form, `Risks.tsx` the warnings and their limits, `Targets.tsx` the target allocation card and form, `Realized.tsx` Realized P&L, `AssetPicker.tsx` the asset search, `Crash.tsx` the error boundary, `bits.tsx` the small parts several screens share, and `pages/` the Transactions screen and its forms, and Settings. `lib/useView.ts` polls the view, `lib/prefs.ts` holds the table of saved choices and `pick()`, which reads one from the address, this device or the server, `lib/address.ts` keeps the search and the opened rows in the address, `lib/unsaved.ts` asks before something typed is lost, `lib/find.ts` searches the entries, `lib/useOrder.ts` shows a new order on every page at once, `lib/useSave.ts` gives every form one way to save and show an error, `lib/price.ts` looks up a day's price for a form, `lib/returns.ts` picks returns and yardsticks by currency, `lib/format.ts` formats by locale, `lib/i18n.ts` holds both languages, and `lib/sample.ts` is the made-up portfolio.

Theme, language, period, column and currency are kept in `localStorage` so they show at once, and on the server so they follow the owner between devices. Chart lines stay in `localStorage` only, so each device keeps its own. The address can override the shared choices with `?theme=`, `?lang=`, `?period=`, `?show=` or `?ccy=`.

### Service worker (`web/public/`)

The installed app is the same site plus `manifest.webmanifest` and the icons. `sw.js` runs in any built app in a browser, installed or not. `npm run dev` doesn't register it.

Pages and numbers go to the server first. The server gets 3 seconds for a page and 6 for numbers, because a sleeping computer doesn't refuse, it just never answers. The last page and the last answers from `/api/v1/view` and `/api/v1/entries` stay on the device as a fallback, marked with `X-Saved-At` so the page can say how old they are. Files under `/assets/` come from the device first, because a build gives each file a new name. Writes pass straight through and fail plainly when there's no server.

## Where things live

| To change | Look in |
|---|---|
| A transaction kind | `Txn` in `shared/view.ts`, `TXN_KINDS` and `parseTxn()` in `server/domain.ts`, then `expand()` |
| How a return is measured | `buildReport()` in `server/report.ts`, and `dayReturn()` in `server/returns.ts` |
| Lots and cost | `positions()` in `server/positions.ts` |
| A price source | `server/feeds/`, then `FEEDS` in `server/schedule.ts` and `PRICES` in `server/pricing.ts` |
| What an entry must satisfy | `checkEntry()` in `server/entries.ts` |
| The chart's lines | `chartOf()` in `server/benchmarks.ts`, then `web/src/Chart.tsx` |
| A built-in asset | `BUILT_IN_ASSETS` in `server/domain.ts`, and `PURE_GRAMS` for gold |
| What the screens receive | `shared/view.ts`, then `view()` in `server/view.ts`, and `VIEW_VERSION` if a saved copy would break |
| A stored preference | `pref()` in `server/db.ts`, and its parser in `server/entries.ts` |
| A saved screen choice | `PREFS` in `web/src/lib/prefs.ts` |
| Screen text | `web/src/lib/i18n.ts`, both languages |
| Backups | `server/backup.ts` |
| Alpaca keys entered on the screen | `server/keys.ts`, and `web/src/ConnectStocks.tsx`, which the asset search, the ranked list and Settings open |
| Risk rules and target allocation | `server/risks.ts` |
| What works offline | `web/public/sw.js` |
| The money invariants | `scripts/verify-invariants.ts` |
| The downloads and their updates | `scripts/release.ts`, `scripts/desktop/`, `server/desktop.ts`, `server/updates.ts`, `server/running.ts` (stopping and restarting from the page) and `server/install.ts` (menu entries and starting at login). See [releasing](releasing.md) |
