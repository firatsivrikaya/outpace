# Overview

The first page says what the money is worth, what went in, and how it did over a chosen period, in lira or dollars.

## Sub-features

- `total-matches-server` shows the total, money put in and page title from the server's numbers.
- `each-period-shows-its-return` changes the return for all six periods.
- `dollars-switch-the-page` moves the total and the inflation line to dollars.
- `choices-survive-reload` keeps period and currency on a bare address.
- `choices-follow-to-another-device` carries language, currency and period to a new browser.
- `what-moved-over-a-month` names the biggest moves.
- `theme-sticks` keeps a dark theme after a reload.
- `sources-can-be-read` opens the list of price sources.

## How to get to it (user POV)

- Open the address, or choose `Overview` in the top bar on a desktop or the bottom bar on a phone.
- Choose a period or currency in the radio groups under the total.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **Totals.** Open `/`. Run `$V run --only overview`. The total equals `view.value.TRY` and the line beneath it reads `Money put in` plus total minus gain.
- **Periods.** Choose each of `Today`, `1W`, `1M`, `YTD`, `1Y`, `Since purchase`. The first tile shows that period's return, or its yearly rate when the view has one.
- **Currency.** Choose `1Y`, then `$ USD`. The total equals `view.value.USD` and the line under the second tile names US inflation.
- **Another device.** Change language, period and currency, then open the bare address in a new browser context. Its controls match.
- **Theme.** Choose `Dark` from the `Theme` menu, then reload. `<html>` keeps the `dark` class.

## Gotchas

- An address with `?lang=tr` isn't a choice, so the server isn't told. The journey clicks the language switch first, or the other device stays in English.
- Choices save a moment after the click. Wait 300ms before reading them on another device.
- `What moved` hides on `Since purchase`. That step uses `?sample&period=m`.
