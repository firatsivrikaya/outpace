# Entry forms

The transactions page adds any of nine kinds of entry, sets a balance, and edits or removes what's there. Numbers are read the way the page's language writes them.

## Sub-features

- `opens-from-the-bottom-or-top-nav` reaches the page and opens the form.
- `adds-a-deposit`, `adds-a-withdraw`, `adds-a-fee`, `adds-a-convert`, `adds-a-dividend`, `adds-a-interest`, `adds-a-depositOpen` save each kind and read it back.
- `a-buy-fills-its-price-and-total` looks up a price for a new fund and shows the total.
- `a-sale-over-what-is-held-is-refused-in-the-users-language` stores nothing and explains why, in the page's language.
- `sell-all-empties-the-position` fills in the quantity and sells out.
- `a-word-is-not-a-number` refuses text.
- `edit-changes-the-entry` puts the entry back in the form and saves a change.
- `remove-goes-at-once` removes without a question, because Undo takes its place.
- `undo-brings-it-back` restores the entry just removed.
- `search-narrows-the-list` shows only the entries that match.
- `remove-refused-when-a-sale-depends-on-it` keeps a buy that a sale needs, and explains why in the page's language.
- `set-balance-for-cash-and-a-new-fund` sets lira and a fund not held yet.
- `sample-has-no-ledger` shows a sentence and no form.

## How to get to it (user POV)

- Choose `Transactions`, then `Add a transaction` or `Set balance`.
- The pencil and bin at the end of a row edit and remove it.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **A kind.** Choose it under `Type`, fill the fields, and choose `Save`. Run `$V run --only entry-forms`. The new entry on the server has the typed values and the form says `Added.`.
- **Turkish numbers.** The same step types `1.234,5`, and the server stores 1234.5.
- **Refusal.** Pick `Sell`, `AAA`, quantity 500, and save. The server stores nothing, and the message on the page must not be English on a Turkish page.
- **Remove.** Choose the bin. The entry goes at once, and its row keeps an `Undo`.

## Gotchas

- Both Turkish refusal steps fail today: see Known failures.
- Pick an asset by choosing it in the list. Typing alone leaves Save disabled.
- The form keeps its kind after a save, and a failed save leaves the typed text. Choose a kind in every step.
- The edit values arrive a moment after the title. Poll the field.
- Find a new entry by the id that wasn't there before the save, since several entries can share a kind.

## Known failures

- The server's refusals are English and the page shows them as they come. On a Turkish page: `You held 70 AAA on that day, so you can't sell 500` and `That would leave too little CCC for what you sold on 2026-03-02`.
