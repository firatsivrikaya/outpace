# Offline

The app keeps the page and the last numbers on the device. When the computer can't be reached, it opens from them, says so, and refuses writes plainly. A sleeping computer never answers, which is different from a refused connection, so both are driven.

## Sub-features

- `saves-numbers-while-the-server-is-up` installs the service worker and saves the view and the list.
- `sleeping-server-opens-from-the-device` shows the saved total and the `Offline` line.
- `sleeping-server-still-lists-transactions` shows the saved list.
- `sleeping-server-refuses-a-write-plainly` says `Nothing was saved` and stores nothing.
- `waking-clears-the-banner` removes the line by itself.
- `a-write-works-after-waking` saves as usual.
- `refused-connection-falls-back-at-once` opens from the device and refuses a write within moments.

## How to get to it (user POV)

- Close the lid on the computer running Outpace, then open or reload the app on a phone. Or stop the server.

## Driving it with verify.ts

Preconditions: seed `ledger`. The browser talks to the gate in `scripts/harness.ts`, not to the app.

- **Sleep.** `c.gate.sleep()` accepts connections and answers nothing. Reload. Run `$V run --only offline`. The notes record about 3s for the page and 9s for the numbers, which matches the 3s and 6s waits in `web/public/sw.js`.
- **Write.** Add a deposit while asleep. `Nothing was saved` must appear within 15s, and the server must not have the entry.
- **Wake.** `c.gate.wake()`. The line goes within one retry, about 5s.
- **Refused.** `c.gate.refuse()` stops listening. The numbers come back in about 100ms and a write is refused in under 200ms.
- **By hand.** `$V up`, open the URL twice, `$V sleep`, reload, `$V wake`.

## Gotchas

- `sleeping-server-refuses-a-write-plainly` fails today: see Known failures.
- The first load only installs the worker, so reload once before sleeping, or nothing is saved.
- The transactions list is saved only after a visit to that page.
- `context.setOffline` fails at once and hides every sleeping-server bug.
- Waking drops what the gate held. A real computer could still receive a held write, and that isn't covered: the page may have said nothing was saved while the write lands.
- The gate listens on `127.0.0.1`, so this doesn't prove the Tailscale path.

## Known failures

- Nothing limits how long a write waits, and writes aren't handled by the service worker. Against a sleeping server, Save stays disabled with no message for as long as the server sleeps.
