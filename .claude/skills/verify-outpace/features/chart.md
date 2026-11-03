# Chart

What your money made draws the portfolio's gain beside what the same money would have made elsewhere. The list beside it shows the values for the day being read.

## Sub-features

- `draws-and-names-its-lines` draws an image whose label names the portfolio.
- `starts-with-what-fits` starts with fewer lines on a phone.
- `reads-a-day` moves the date and values by mouse on desktop and by a real tap on a phone.
- `reads-a-day-by-keyboard` steps with the arrows and returns with Escape (desktop).
- `hovering-a-name-fades-the-rest` fades other lines (desktop).
- `a-name-turns-its-line-on-and-it-stays` keeps a choice after a reload.
- `dollars-redraw-it` relabels the chart in dollars.
- `a-period-changes-its-range-and-today-has-none` changes the axis, and `Today` removes the chart.

## How to get to it (user POV)

- It's on the overview, below the ranked list.

## Driving it with verify.ts

Preconditions: `?sample`, which has enough history for every line.

- **Read a day.** Point at the middle of `role=img` named `What your money made`, or tap it. Run `$V run --only chart`. The date beside the title changes, so does the `Your portfolio` row, and one upright crosshair appears. The zero line shares its gray, so count only vertical lines.
- **Keyboard.** Focus the chart, press ArrowLeft 20 times, then Escape. The date moves and comes back.
- **Lines.** Press the `Gold` row, then reload. `aria-pressed` stays `true`.
- **Periods.** Choose `1M`, then `Today`. The axis labels change, then the chart leaves the page.

## Gotchas

- A tap on a line reads a day, and a click on a line switches it. Only the list switches lines on touch.
- Line choices live in this browser's `localStorage`, not on the server.
- `S&P 500` is off at first below 620px of chart width, not at a phone's user agent.
- A pointer resting on the chart also sets the day. Move it away before using the keyboard.
