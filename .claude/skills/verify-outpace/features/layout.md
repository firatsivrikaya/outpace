# Layout

The app works from a small phone to a wide monitor, with the nav at the bottom on a phone and in the top bar on a desktop. Every other feature's journey also runs at 1280×900 and on a 390×844 touch screen, and every step fails if the page scrolls sideways.

## Sub-features

- `no-page-scrolls-sideways` covers `/`, `/?sample` and `/transactions` at 320, 360, 390 and 430px on phone, and 768, 1024, 1280 and 1920px on desktop.
- `open-record-fits` opens a holding and finds no table hiding columns behind a sideways scroll.
- `nav-sits-where-a-thumb-or-mouse-expects` pins the nav to the bottom with 44px targets on a phone, and to the top bar on a desktop.
- `nothing-hides-behind-the-bottom-nav` keeps the last line clear of the bottom bar.

## How to get to it (user POV)

- Open the app on any device, or resize the window.

## Driving it with verify.ts

Preconditions: seed `ledger`.

- **Widths.** Run `$V run --only layout --screen phone`. The step lists any width and page where `scrollWidth` passes the window.
- **Nav.** The bottom edge of `nav` is at 844 on a phone, and each button is at least 44px tall.
- **Foot of the page.** Scroll to the end. The footnote ends above the nav.

## Gotchas

- `npm run test:e2e` only checks 360px.
- Below 381px the `Holdings` title is for screen readers only.
- Playwright's phone is Chromium with touch. Safari on an iPhone isn't covered.
