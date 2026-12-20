# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

One web app (Vite + React + TypeScript, UI built from shadcn/ui components on Tailwind), served by a self-hosted Node + SQLite backend over one HTTP API, and installable as a PWA on phone and desktop. Tauri 2 or Capacitor may wrap the same build for store apps later. Desktop, web and mobile are all first-class from the start, so every screen must work from phone width to a wide desktop window.

## Users

The owner, a Turkish investor who holds funds, stocks, gold, cash and crypto across several brokers and checks the portfolio often on phone and desktop. The app is English first and will later open to other investors, Turkish users among them. Some will know less than the owner, so screens must stay clear to someone who doesn't already know every term.

## Product Purpose

Outpace is a portfolio tracker that answers the question a nominal gain can't. Did this holding, and the whole portfolio, beat inflation and the market? Turkish markets are built in alongside US stocks and crypto. Success means the owner can open the app and see, in a few seconds, what the portfolio is worth and whether it is actually growing.

## Positioning

Every holding and the total are shown in TRY or USD, before and after inflation, with TÜFE for lira and US CPI for dollars. The portfolio also answers two questions. Did it beat TÜFE? Did it beat the S&P 500 and the Nasdaq 100? Each benchmark is a "shadow" of the same deposits, made on the same days. Switching between TRY and USD changes money amounts and percentages, because a return in dollars isn't the return in lira. See docs/architecture.md. Turkish asset classes are first-class. They are TEFAS funds, BIST stocks, gram gold, physical coins (çeyrek, yarım, tam, Cumhuriyet) and 22-carat bracelets. Gold has one price, its market value, with no separate buy and sell prices.

## Operating Context

- Quick checks on the phone during the day, and longer reviews on desktop.
- Prices come from flaky, unofficial Turkish sources (TEFAS, İş Yatırım). When a source fails the app shows the last good value with its time, so the user always needs to see how fresh each price is.
- TEFAS funds price once a day, BIST is delayed, CPI is monthly and published around the 3rd. Different holdings are fresh to different degrees at any moment.
- History is entered as transactions: buys, sells, deposits, conversions, dividends and interest.

## Capabilities and Constraints

- The asset classes are TEFAS funds, BIST stocks, gold (ounce in USD, gram in TRY, physical coins, bracelets), FX and cash (TRY, USD, EUR), fixed-term deposits, crypto, US stocks.
- Holdings and returns are derived from transactions and dated prices, never stored as truth.
- Every asset has one standard identifier, `MARKET:SYMBOL`, and users pick assets from a search over these identifiers, never by free text. The symbol is the market's own code where one exists: `BIST:THYAO`, `TEFAS:TTE`, `NASDAQ:QQQM`, `NYSEARCA:SPY`, `FX:USDTRY`, `CRYPTO:BTC`, `CASH:TRY`, `GOLD:XAUUSD`. The market prefix is required because bare codes collide (TEFAS fund MAC and NYSE stock MAC). Where no ticker exists, Outpace defines its own codes: `GOLD:GAUTRY` for gram gold, `GOLD:CEYREK`, `GOLD:YARIM`, `GOLD:TAM`, `GOLD:CUMHURIYET`, `GOLD:ATA` and `GOLD:BILEZIK22` (per gram) for physical gold. A deposit is not a listed asset. It is a cash position with its own rate and maturity.
- Self-hosted and single-user for now. Each user's ledger is its own file, so the schema has no user id and accounts can come later.
- English is the primary language, and Turkish is a full translation, switchable. Numbers follow the active locale (1.234,56 ₺ in Turkish).
- The benchmarks are TÜFE, US CPI, S&P 500, Nasdaq 100, gold, dollars, BIST 100 and a money market fund in each currency, all handled the same way, as dated series the deposits are replayed into. Beating TÜFE equals the real return. The US indices are SPY and QQQ with dividends reinvested, measured in dollars.
- CPI comes from the TCMB consumer prices page, a public table of monthly and annual TÜFE changes since 2005, chained into an index. No key is needed. The current month is estimated from the last monthly rate until TÜİK publishes it.
- Holdings since purchase show open lots against cost, as brokers do. Other periods are time-weighted. The total since purchase is a yearly rate once the money has been in for a year on average, and until then the gain over the most money ever in. The benchmarks replay the money into a shadow and compare what it would be worth.
- Still undecided is which home currency and which inflation index replace TRY and TÜFE for users outside Turkey. The benchmark model already allows any series.

## Brand Commitments

- Standard UI components (shadcn/ui), not a custom visual world. The user rejected the bespoke exchange-board design on 2026-10-28.
- The quality bar is the Linear and Vercel dashboards: neutral grays, crisp tables, one accent colour.
- The theme follows the device's light or dark setting, with a manual switch.
- Screens shown to the user default to English, and Turkish stays one click away.

## Evidence on Hand

- The owner's real Midas order history, kept in a folder outside this repository. It is private and must never appear in mockups, fixtures or anything that leaves the machine. Mockups use made-up sample data.
- The name is Outpace, chosen on 2026-10-28 to replace the working name Portföy. The only visual asset is the app icon, a white rising line above a dashed gray one.

## Product Principles

1. Lira and dollars are equal citizens. One switch shows either, before and after that currency's own inflation.
2. Honest about data. Every price carries its age, and a stale or failed source is visible, never hidden.
3. Turkish markets are native. TEFAS, BIST, gram gold, coins and Turkish units work as well as US stocks do, not as add-ons.
4. Readable without the jargon. An expert reads it fast, and a newcomer can still follow it.
