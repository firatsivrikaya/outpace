# Architecture

Outpace as of November 2026: structure, runtime model, failure behaviour, trust boundary and the decisions behind them, then each part in detail. What the app does is in the [README](../README.md), what it can't do is in [limits](limits.md), and what's next is in the [roadmap](../ROADMAP.md).

## System context

A self-hosted, single-user portfolio tracker for Turkish investors. It answers one question for every holding and for the whole portfolio: what is the money worth, and did it beat a yardstick? The yardsticks are flat lira, flat dollars, TÜFE, US CPI, the S&P 500, the Nasdaq 100, gold, BIST 100 and a money market fund in each currency.

About 6k lines of TypeScript plus 223 unit tests and 38 browser tests, in three parts:

- **Server** (`server/`): Node with its built-in SQLite. It holds the ledger, fetches prices on a schedule and computes every number.
- **Web app** (`web/`): React, built by Vite, with shadcn/ui on Tailwind. It shows what the server computed and does no finance of its own.
- **Wire types** (`shared/view.ts`): the one module both sides import.

Outside sources: TEFAS, İş Yatırım, Binance, TCMB (rates and TÜFE), BLS (US CPI) and Alpaca. Only Alpaca needs keys. The ledger never goes to any of them. Alpaca and Binance receive tickers, never quantities or amounts.

## Runtime topology

`npm start` runs `vite build`, then one Node process on `127.0.0.1:8790`. That process serves the API, serves the built app from `dist/`, and runs the price scheduler. There are no other services.

`npm run dev` (`server/dev.ts`) runs the same server plus Vite on port 5317. Don't run both, because two schedulers would write to the same database.

If the port is taken, the server exits instead of staying alive with a scheduler and no way in.

## Core abstractions

| Abstraction | Where | What it is |
|---|---|---|
| `Txn` | `server/domain.ts` | What a person or broker did: `buy`, `sell`, `deposit`, `withdraw`, `convert`, `dividend`, `interest`, `fee` or `depositOpen`. Parsed at the boundary by `parseTxn`. |
| `Posting` | `server/ledger.ts` | One balanced leg of a transaction, on a `holding`, `income`, `expense` or `external` account. Only `expand()` makes them. |
| `Scope` | `server/ledger.ts` | The whole portfolio or one asset. `inside()` says which accounts belong to it. |
| `Series` | `server/series.ts` | Dated points read with `at()`. `step` carries the last point forward, and `cpi` interpolates. |
| `Convert` | `server/money.ts` | Currency conversion at bank sides, always through the home currency. |
| `Feed` | `server/feeds/feed.ts` | One outside source: how long a fetch stays good, how far it may lag, what it still needs, and how to pull. |
| `Asset` | `server/domain.ts` | `MARKET:SYMBOL`, with a unit, a quote currency, names and a price series. |
| `View` | `shared/view.ts` | Everything the screens show, every period at once, already computed. |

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

The return yardsticks are each measured in their own currency. Benchmark verdicts are worked out for every display currency, with the yardstick converted at each day's rate, so BIST 100 in dollars is the index over the dollar rate. Idle money has one benchmark per currency: the GTL fund in lira, and BIL, very short US Treasury bills, in dollars.

### Three ways to measure a return

`buildReport()` in `server/report.ts` picks one per scope and period. The shadow alone can't do every job.

| Scope and period | Method | Why |
|---|---|---|
| Total, since purchase | `yearlyReturn` with a year of history, else `timeWeighted` | Answers "did my money, moved when I moved it, beat X?" |
| Holding, since purchase | `sinceBought`: open lots against cost | What brokers and tickr show. The shadow divides by the money still in, so a position traded in and out divides by almost nothing: real trades gave +619.7%. |
| Holding or total, shorter period | `timeWeighted` | The same reason, and a large deposit otherwise waters down what was already invested. |
| Cash, shorter period | `currencyMove` | A balance that passes through zero has nothing to compound. |

`timeWeighted` chains the days between flows, with marks at `day − 1` and `day`. On a day money comes in, the day's return is what yesterday's holdings did at today's prices, so a large deposit doesn't water it down. New money that paid anywhere between the old price and the close paid a fair price. What it lost beyond that, a fee or a dealer's premium, is charged against all the money at work, so a day can't lose more than everything. A total below zero means a deposit is missing, and that step is skipped. The gain in money is always `v1 − worth`, so it's the same whichever percentage is shown.

With a year of history, the total since purchase and its benchmark verdicts also carry `yearlyReturn()`, the IRR of the flows, each grown by the yardstick first. Every other percentage on the total, and every benchmark verdict, is `timeWeighted()`, chained in the display currency with the yardstick converted at each day's rate. `v1 / worth − 1` was the first form. It divides by what's left, so taking out three quarters of a portfolio turned a true 20% into 200%.

### Flows are whatever crosses the scope's boundary

- A dividend leaves the QQQM scope, so it counts in QQQM's return. It stays inside the portfolio, so it isn't new money.
- A conversion's spread is a loss, not a withdrawal.
- A buy with `funding: 'external'` is a deposit and a buy in one entry.

No transaction kind has its own branch in the return code.

### Lots

`positions()` in `server/report.ts` walks the ledger first in, first out. A day's buys sort before its sells, fees stay out of cost, and a sold-out position is forgotten. Cash keeps lots too, built from its postings. Interest arrives at zero cost, so it shows as a return. A balance that dips below zero is tracked, and the next arrival fills that hole before it becomes a lot.

Splits are never stored in entries. Entries keep the quantities traded and prices stay raw, and `grownBy()` scales a quantity between two days. A split counts from the first price after it, because New York opens hours after Istanbul's day starts, and doubling the shares against the old price would double the value until then.

## Concurrency

Node runs one thread, and `node:sqlite` is synchronous, so a request never sees a half-applied write.

The scheduler in `server/index.ts` never overlaps itself. A pass starts a minute after the last one ends, or at once after a write. A write during a pass sets a flag, and one more pass follows. Feeds in a pass run in parallel, but they write different series.

Each file has one writer: only the scheduler writes market prices, and only API handlers write to the ledger.

## Consistency and failure

- **Balance is enforced at write time.** `record()` runs `expand()`, which refuses an entry whose postings don't sum to zero. No ledger can hold an unbalanced entry.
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

- **The server has no fallback.** Before the first scheduler pass the view answers 503 and the client retries, and the same happens when a new entry needs a rate that hasn't arrived. When the server is down the screen says so, or the installed app shows its saved copy and says how old it is. The made-up portfolio only appears with `?sample`.
- **Backups are written whole.** `backUp()` writes to `<day>.partial` with `VACUUM INTO` and renames it only when every file is done. Running twice on a day changes nothing.

## Trust boundary

The server binds to `127.0.0.1` because there is no login. Anything that can reach the port can read and change the ledger, except a page in a browser: requests with another site's `Origin`, or a `Host` that isn't this machine or a `*.ts.net` name, are refused. Phones reach it through `tailscale serve`, which stays inside the owner's tailnet. Opening it to anyone else needs a login first.

External input is parsed at the edge: `parseTxn`, `parseDay` and `parseCcy` for requests, and one parser per feed for responses. Inside those, code trusts its types. Static files are served only from `dist/`.

An installed device keeps the last view and entries in its browser storage, so those figures sit on the device under its own lock.

Keys live in `.env.local`, which is gitignored, along with `data/`. Real ledger data never goes into fixtures, commits or screenshots. Tests use made-up rows.

## Key flows

### Adding a transaction

1. The form posts to `/api/v1/entries`. Assets come from search, so the id is real.
2. `addEntry()` parses it and `checkEntry()` refuses a date outside 2005 to today, a currency with no rates, and anything that leaves a sale short, splits included. Only then is a TEFAS or BIST asset created.
3. `record()` checks the balance and stores it.
4. The server starts a scheduler pass at once. `needOf()` sees any new fund, stock or date, and feeds backfill what's missing.
5. The client reloads the view, retrying on a 503 until the rates are in.

### Showing the overview

The client fetches `/api/v1/view` every minute with its ETag. `view()` reads only what's stored, so a slow source can't delay a request. It builds the price series, runs `buildReport()` once per period and folds the results into one document. The ETag is a hash of that document, because the view holds only absolute times. Source fetch times are part of it, so in practice it changes with each pass, and a 304 only comes between passes.

Switching period, currency or column needs no request.

### A scheduler pass

`tick()` works out `needOf()` from the ledgers, then calls `refresh()` on every feed. A feed runs when its TTL has passed, or a minute after a failure, or whenever `wants()` says the ledger needs points it doesn't have. After the first pass of a day, `backUp()` runs.

## Decisions

| Decision | Why |
|---|---|
| Double-entry ledger | A buy from existing cash isn't new money and a conversion isn't a withdrawal. The boundary rule handles both without special cases. |
| Lots for holdings, not the shadow | The numbers must match tickr and brokers. The user's own broker figures disproved the alternative. |
| Raw closes plus dividends and splits, not adjusted closes | Providers rewrite adjusted closes after every dividend, so stored points from different days would drift apart silently. |
| Market data and ledgers in separate files | No query can forget a `WHERE user_id`. Removing a user removes a file. |
| Fetching never happens during a request | A flaky Turkish source can't slow the screen. |
| Clients do no maths | The web app and any later client can't disagree, and one payload serves every period. |
| Gold from PAXG × the central bank rate | Both are sources the owner can name. Truncgil was removed because it couldn't be vouched for, and Nadir has no public feed. |
| US prices by tickr's rule | Both apps must show the same price. Checked against tickr's own client: worst gap 0.153%. |
| No runtime coupling to tickr | Validation reads tickr, but Outpace runs without it. |
| Cash has no cost basis on screen | Holding a currency isn't an investment. Its value is its cost in its own currency. |
| Reordering by arrows, not dragging | It works the same with a finger, a mouse and a keyboard. |
| The app is started by hand | The owner's choice, so backups run after the first pass of each day it's on. |
| Installable as a PWA, not a native app | One user doesn't justify a second codebase, a developer account and store review to show the same screens. |
| A hand-written service worker | About 130 lines with one rule, server first, is easier to trust with money figures than a caching library. |
| Offline is read-only | The ledger lives on the computer, so a change made elsewhere would have nothing to merge with. |
| Every weekday's rate is stored | Carrying the last stored rate across a gap put charts and gold prices months out of date. |

## Known risks

- The shadow-based figures are pulled toward zero by recent money. See [limits](limits.md#returns).
- TEFAS, TCMB and İş Yatırım are public pages, not contracted APIs, and can change without notice. A change shows up as a failed source, not a wrong price, as long as the parser rejects the new shape.
- Reads of the ledger order a day's entries by when they were recorded, so an edit moves an entry to the end of its day.
- Backups share one disk with the live data.
- Profiles aren't stored. `DEFAULT_PROFILE` applies, and a home other than lira has no rates to use.

## Subsystems

### Server modules

`entries.ts` holds every rule for changing the ledger. `pricing.ts` says how each asset gets its price. `schedule.ts` runs the feeds. `view.ts` builds the screen document and only reads. `search.ts` finds assets, and `index.ts` is the HTTP layer.

### Ledger (`server/ledger.ts`, `server/domain.ts`)

`expand()` is one exhaustive switch. Legs may carry their own day, which is how a term deposit posts its payout on maturity from a single entry. `accrual()` values a deposit each day: simple interest on actual/365, after tax.

### Reports (`server/report.ts`, `server/outpace.ts`)

`windowOf()` turns a period into its start day. `buildReport()` returns the returns, benchmarks, holdings and what moved for one period. `positions()` returns lots, cost, trades and first purchase dates.

### Feeds (`server/feeds/`)

| File | Feeds | Notes |
|---|---|---|
| `tefas.ts` | `tefas` | At most 60 months per request. Dated by the newest fund, so a closed one can't make the source look behind. |
| `bist.ts` | `bist` | Raw closes from İş Yatırım. Rows are sorted first, because they can arrive out of date order. A jump of 1.1× or more between raw and adjusted prices is stored as a bonus issue, and the same jump the other way as a consolidation. |
| `crypto.ts` | `crypto` | Binance daily USDT pairs. |
| `gold.ts` | `binance` | PAXG ounce. `goldSeries()` and `PURE_GRAMS` derive each product. |
| `tcmb.ts` | `tcmb` | `today.xml` plus the daily archive: the ledger's days, then every weekday since the oldest known day, 50 requests a pull. Days with no rate are skipped. |
| `cpi.ts` | `cpi`, `uscpi` | TCMB's monthly table chained into an index, and BLS's CPI-U index. Each month's level lands on the 1st of the next month. |
| `alpaca.ts` | `alpaca`, `catalog`, `quotes` | Closes, dividends and splits; the whole asset list; and the latest trade. `feedsAt()` and `latestPrice()` are tickr's rule. |

`PRICES` in `server/pricing.ts` says how each asset's series is assembled and which source's age it shows. A US stock is its closes up to yesterday, then the latest trade.

### Storage (`server/db.ts`)

- `data/market.db`: assets, points, misses (days a source has no value for) and the source log.
- `data/users/default.db`: entries and prefs, which hold the overview order, warning limits, target allocation, screen choices and the user's fund price corrections. Corrections stay in the ledger file because the scheduler rewrites market prices.

### API (`server/index.ts`)

| Route | Does |
|---|---|
| `GET /api/v1/view` | The overview document, with ETag |
| `GET /api/v1/assets?q=` | Search, folded with Turkish rules: SQLite's own folding doesn't map ı to i |
| `GET`, `POST /api/v1/entries` | List and add entries |
| `PUT /api/v1/entries/:id` | Supersede an entry with an edited one |
| `DELETE /api/v1/entries/:id` | Tombstone an entry |
| `POST /api/v1/balance` | Set balance: records the difference as a deposit or withdrawal for cash, and as a buy or sell with outside money for a fund |
| `PUT /api/v1/order` | Saves the overview order |
| `PUT /api/v1/limits` | Saves the warning limits |
| `PUT /api/v1/targets` | Saves the target allocation, which must add up to 100 or be empty |
| `PUT /api/v1/ui` | Saves screen choices so other devices pick them up |
| `GET`, `PUT`, `DELETE /api/v1/price` | Reads a fund's price on a day, and sets or clears a correction to it |

Routes sit under `/v1`, because a later installed client could meet a server of a different version.

### Web app (`web/src/`)

`App.tsx` holds routing and the overview, `Holdings.tsx` the table and reorder mode, `UpdatePanel.tsx` the row's update form, `Chart.tsx` the value chart and its list of lines, `Risks.tsx` the warnings and their limits, `Targets.tsx` the target allocation card and form, `Realized.tsx` Realized P&L, and `pages/` the Transactions screen and its forms. `lib/useView.ts` polls the view, `lib/format.ts` formats by locale, `lib/i18n.ts` holds both languages, and `lib/sample.ts` is the made-up portfolio. Theme, language, period, column and currency are kept in `localStorage` so they show at once, and on the server so they follow the owner between devices. The address can override them with `?lang=`, `?period=`, `?show=` or `?ccy=`.

### Installed app (`web/public/`)

The installed app is the same site with `sw.js` in front of it, plus `manifest.webmanifest` and the icons. The server always goes first. It gets 3 seconds for a page and 6 for numbers, because a sleeping computer doesn't refuse, it just never answers. The app's files and the last answers from `/api/v1/view` and `/api/v1/entries` stay on the device as a fallback, marked with `X-Saved-At` so the page can say how old they are. Writes pass straight through and fail plainly when there's no server. Registration only happens in a built app, because in development it would serve old code.

## Where things live

| To change | Look in |
|---|---|
| A transaction kind | `TXN_KINDS` and `Txn` in `server/domain.ts`, then `expand()` |
| How a return is measured | `buildReport()` in `server/report.ts` |
| A price source | `server/feeds/`, then `FEEDS` in `server/schedule.ts` and `PRICES` in `server/pricing.ts` |
| What an entry must satisfy | `checkEntry()` in `server/entries.ts` |
| The chart's lines | `chartOf()` in `buildReport()`, then `web/src/Chart.tsx` |
| A built-in asset | `BUILT_IN_ASSETS` in `server/domain.ts`, and `PURE_GRAMS` for gold |
| What the screens receive | `shared/view.ts`, then `view()` in `server/view.ts` |
| Screen text | `web/src/lib/i18n.ts`, both languages |
| Backups | `server/backup.ts` |
| Risk rules and target allocation | `server/risks.ts` |
| What works offline | `web/public/sw.js` |
