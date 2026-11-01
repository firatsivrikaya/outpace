# Language

Every page works in English and Turkish, with numbers, dates and money written the local way. Every other feature's journey also runs in both.

## Sub-features

- `the-switch-changes-page-numbers-and-title` changes the language, title and number format in place.
- `overview-in-one-language` finds no phrase from the other language on the overview.
- `sample-in-one-language` does the same for `?sample`.
- `transactions-in-one-language` does the same with the form open.
- `dates-and-money-read-locally` formats a date and an amount with the app's formatter.

## How to get to it (user POV)

- Choose `EN` or `TR` in the top bar. The choice follows to other devices.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **Switch.** Choose the other language. Run `$V run --only language`. `<html lang>`, the title and the total change at once.
- **One language.** Open a page, open a row and the first details. No string of nine letters or more from the other language's `STRINGS` is on the page.

## Gotchas

- This check only knows `STRINGS`. Text from the server, such as refusals, gets past it, so [Entry forms](entry-forms.md) checks those.
- The app's default language is English. Screenshots shown to the owner stay in English unless Turkish is the point.
