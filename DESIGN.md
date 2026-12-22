---
name: Outpace
description: A portfolio tracker that shows whether your money beat inflation and the market.
colors:
  background: "oklch(1 0 0)"
  foreground: "oklch(0.145 0 0)"
  card: "oklch(1 0 0)"
  primary: "oklch(0.205 0 0)"
  primary-foreground: "oklch(0.985 0 0)"
  muted: "oklch(0.97 0 0)"
  muted-foreground: "oklch(0.52 0 0)"
  accent: "oklch(0.97 0 0)"
  border: "oklch(0.922 0 0)"
  input: "oklch(0.922 0 0)"
  ring: "oklch(0.708 0 0)"
  gain: "oklch(0.52 0.13 155)"
  loss: "oklch(0.55 0.2 27)"
  warn: "oklch(0.55 0.13 70)"
  warn-bg: "oklch(0.97 0.04 85)"
  warn-border: "oklch(0.88 0.09 85)"
  series-1: "#2a78d6"
  series-2: "#eb6834"
  series-3: "#1baf7a"
  series-4: "#eda100"
  series-5: "#e87ba4"
  series-6: "#008300"
  series-7: "#6250d6"
  background-dark: "oklch(0.145 0 0)"
  foreground-dark: "oklch(0.985 0 0)"
  card-dark: "oklch(0.18 0 0)"
  primary-dark: "oklch(0.922 0 0)"
  primary-foreground-dark: "oklch(0.205 0 0)"
  muted-dark: "oklch(0.269 0 0)"
  muted-foreground-dark: "oklch(0.72 0 0)"
  accent-dark: "oklch(0.269 0 0)"
  border-dark: "oklch(1 0 0 / 10%)"
  input-dark: "oklch(1 0 0 / 15%)"
  ring-dark: "oklch(0.556 0 0)"
  gain-dark: "oklch(0.75 0.14 155)"
  loss-dark: "oklch(0.72 0.16 25)"
  warn-dark: "oklch(0.82 0.13 80)"
  warn-bg-dark: "oklch(0.82 0.13 80 / 8%)"
  warn-border-dark: "oklch(0.82 0.13 80 / 30%)"
  series-1-dark: "#3987e5"
  series-2-dark: "#d95926"
  series-3-dark: "#199e70"
  series-4-dark: "#c98500"
  series-5-dark: "#d55181"
  series-6-dark: "#008300"
  series-7-dark: "#9085e9"
typography:
  display:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontFeature: "'tnum'"
  headline:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1
  body:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "'tnum'"
  label:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "9999px"
spacing:
  table-cell: "8px"
  card-inset: "24px"
  section: "32px"
components:
  button-secondary:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  button-outline-icon:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    size: "32px"
  toggle-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 6px"
  toggle-outline-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.foreground}"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    padding: "24px"
  badge-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
    typography: "{typography.label}"
  alert-stale:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
  freshness-dot:
    rounded: "{rounded.full}"
    size: "6px"
---

# Outpace design system

## Overview

**The category standard, done cleanly.**

Outpace uses stock shadcn/ui components on the shadcn neutral palette, held to the craft level of the Linear and Vercel dashboards. Cards, tables, toggle groups, badges, alerts and dropdown menus do almost all the work. The one hand-drawn piece is the gain chart, an SVG with no chart library. The product's own ideas carry the page. They are the return, the return after inflation, the ranked list of where else the money could have gone, and that chart.

The page is dense but calm. Grays do the structure, and color is kept for meaning. Green and red go on figures, amber goes on anything to treat with care, and seven chart colours tell the chart's lines apart. Every number uses tabular figures so columns line up. Light and dark are equal themes. The theme follows the device by default, and a menu in the top bar can fix it to light or dark.

**Key Characteristics:**
- Stock shadcn/ui components with the neutral palette, light and dark.
- Geist for everything, tabular figures on by default.
- Color only where it carries meaning, which means gain, loss, freshness, warnings and the chart's lines.
- Thin borders and near-flat cards. Depth comes from tone, not shadow.
- One layout from 360px phones to wide desktops, with a bottom nav on phones.

## Colors

A neutral gray scale with three semantic hues (green, red, amber) that never appear as decoration, and seven chart colours that appear only on the chart.

### Primary
- **Near Black / Near White** (primary, primary-dark). The strongest neutral. Used by the selection highlight and any default (filled) button. These are the Save button on Add a transaction, the empty page's Add a transaction, and the crash screen's Reload. An overview with data has no filled button.

### Semantic
- **Gain Green** (gain, gain-dark). Positive returns and how far the portfolio is ahead of an alternative. Also the dot for a live price.
- **Loss Red** (loss, loss-dark). Negative returns, how far the portfolio is behind an alternative, and error text. Also the dot for a failed source.
- **Warning Amber** (warn, warn-bg, warn-border and their dark versions). The dot for an old price. The warning alerts, which use the tinted background, the border and a warning icon, for a suspect price, a holding with no price, and a source that's behind. The tinted background of the server-down line and the offline line.

### Chart
- **Series 1 to 7** (series-1 to series-7 and their dark versions). One colour per line on the gain chart. Series 1 is inflation, 2 the S&P 500, 3 the Nasdaq 100, 4 gold, 5 BIST 100, 6 the money market fund, and 7 dollars. The US and Turkish versions of inflation and money market share a colour, because only one of each shows. The values are plain hex, and they live only on the chart's lines and their keys.

### Neutral
- **Background** (background, background-dark). Page and top bar. The dark page is gray 0.145.
- **Card** (card, card-dark). Same as the page in light. One step lighter (0.18) in dark so cards separate.
- **Muted** (muted, muted-dark). Asset-class group rows (at 50%), row hover and the open row, the active nav button, the You row in the ranked list.
- **Muted Foreground** (muted-foreground, muted-foreground-dark). Secondary text, subtitles, column heads, timestamps. Darkened to 0.52 in light and lightened to 0.72 in dark, from the shadcn defaults, for legibility at 12px. Also the gray "waiting" dot at 50% opacity.
- **Border / Input** (border, input and dark versions). Every hairline, meaning card edges, table rows, outline buttons and toggles. In dark these are white at 10% and 15%.
- **Ring** (ring, ring-dark). Focus rings, at 50% opacity, 3px.

### Named Rules
**The Figures Only Rule.** Green and red color figures, never surfaces, icons, borders or headings. A return is green above +0.05%, red below −0.05%, and plain foreground in between. Negative numbers use a true minus sign (−). There are three exceptions. Freshness dots use both, error text uses red, and the History ledger colours Buy green and Sell red.

**The Amber Means Take Care Rule.** Amber marks a number to treat with care, and nothing else. That means an old, suspect or missing price, or numbers that aren't live because the server can't be reached.

**The One Dot Scale Rule.** Price freshness has one scale, used wherever a dot appears: green live, gray waiting, amber old, red failed. Holding rows show a dot only when their source is old or failed, and the foot of the page shows one per source. The dot is a 6px circle next to a short muted label. The label always says the age in words, so color is never the only signal.

## Typography

**Body font.** Geist Variable (with ui-sans-serif, system-ui)

**Character.** One neutral grotesque at a few weights. Hierarchy comes from size and weight (400, 500, 600), with slight negative tracking on the large figures. `font-feature-settings: 'tnum'` is set on the body, so every figure is tabular.

### Hierarchy
- **Display** (600, 3.75rem, tight tracking). The total, 2.25rem on phones.
- **Headline** (600, 1.5rem, tight tracking). The page title on Transactions and the empty page. The two return figures use this size, and 1.25rem on phones. So do the totals on the Holdings and Realized P&L cards, at 1.25rem everywhere.
- **Title** (600, 1rem, line-height 1). Card titles (Holdings, Target allocation, Realized P&L, All transactions) and the wordmark.
- **Body** (400 or 500, 0.875rem). Table cells, descriptions, alert text. Holding names and values use 500, and so do the section headings on the overview, such as the ranked list's and the chart's.
- **Label** (400 or 500, 0.75rem). Subtitles, freshness labels, group rows, detail labels, the footer, badges.
- **Chart text** (11px). Axis labels inside the chart, the only text below 12px.

### Named Rules
**The Sentence Case Rule.** No uppercase labels, no letter-spaced small caps, no kicker text above headings. Labels are sentence case at 12px in the muted color.

## Layout

A centered column, max 1280px (max-w-7xl), with 16px side padding on phones and 24px from 640px up. Sections stack with 32px between them.

The order on the page, top to bottom:

1. The top bar, then the server-down line or the offline line when one applies.
2. The total with the currency and period toggles.
3. One hairline row with the return and the return after inflation.
4. The ranked list of where else the money could have gone.
5. What moved, on every period but Since purchase.
6. Warnings, each only when it applies, for a suspect price, a holding with no price, and a source that's behind.
7. The gain chart, on every period but Today.
8. Worth knowing, only when a limit is passed.
9. Holdings at full width.
10. Target allocation, only once targets exist.
11. Realized P&L, only once something is sold.
12. A footer with the sources that aren't live, then a disclosure for all sources, then a footnote.

**Breakpoints** (Tailwind defaults):
- **sm (640px).** The period toggle goes from a six-column grid with short labels to one row with full labels (Today, 1W, ... Since purchase).
- **md (768px).** The nav moves from the bottom bar into the top bar. The holdings table adds P&L and shows both return columns, and the return toggle hides. Realized P&L shows every column, and its Sort menu hides.
- **lg (1024px).** The toggles sit to the right of the total. The chart's list of lines moves from two columns under the chart to one column beside it.
- **xl (1280px).** The opened row's detail grid goes to six columns (two on phones, three from sm).

The return row stays two across at every width.

### Named Rules
**The Spoken Verdict Rule.** The race opens with one muted sentence that says what the table shows: how many options you're ahead of, and the names of those ahead of you, in the table's order. Its heading names when the money would have gone in (a month ago, at the start of the year). Today has no race, because one day's moves would rank the options by noise. Without Alpaca keys, one muted sentence under the table says why the US indices are missing, with **Connect US stocks** beside it.

**The Verdict First Rule.** The returns and the ranked list sit directly under the total, above everything else, at every width.

**The Phone Bottom Nav Rule.** Below md, the nav is a fixed bottom bar with a top border, small text and safe-area padding. The page gets 80px bottom padding so it never covers content.

**The Finger Rule.** On a touch screen (`pointer-coarse:`), every button, toggle and tappable label is at least 44px each way. The shared button and toggle sizes carry it, so a new control gets it for free. A mouse keeps the compact 32px and 36px sizes, whatever the width.

**The One Return Column Rule.** Below md, the holdings table shows Asset, Value and one return column. A Return / After inflation toggle in the Holdings card header picks which one.

## Elevation & Depth

Nearly flat. Cards carry the stock shadcn `shadow-sm` and a 1px border. Outline buttons and toggles carry `shadow-xs`. Depth otherwise comes from tone, meaning muted group rows, the muted open row, and in dark a card one step lighter than the page. Only the dropdown menu floats (`shadow-md`).

### Named Rules
**The Hairline Rule.** Separation is a 1px border or a tone step. No heavy or offset shadows, no gradients.

## Shapes

Soft, small radii from one base of 10px. The sizes are 6px, 8px for buttons, toggles and menus, 10px for alerts, and 14px for cards. Badges and freshness dots are fully round. Tables have square rows that run edge to edge inside their card.

## Components

Stock shadcn/ui, plus four small project pieces. They are the freshness dot, the signed figure, the hand-drawn chart, and the crash screen.

### Buttons
- **Shape.** Gently rounded (8px), 32px tall in the top bar.
- **Nav.** The current page is a secondary button (muted fill), and the others are ghost buttons.
- **Theme menu.** A 32px outline icon button showing sun, moon or monitor, opening a radio menu (System, Light, Dark).
- **Focus.** 3px ring in the ring color at 50%.

### Toggle groups
- **Style.** Outline, joined, 32px tall. The selected item takes the accent fill.
- **Uses.** Language (EN / TR), currency, period, and the phone return-column switch.

### Badges
- **Outline badge.** "Sample data" in the muted color.

### Cards
- **Corner Style.** 14px.
- **Background.** Card color, 1px border, `shadow-sm`.
- **Internal Padding.** 24px, with tables running edge to edge.

### Warning alerts
- Stock shadcn alert recolored with warn-bg, warn-border and an amber warning icon. No title, and one line per suspect price or troubled source. Text stays foreground color.

### Holdings table
- The card opens with total Unrealized P&L, labelled Since purchase because the rows below follow the period. On Since purchase a muted line under it says it covers only what is still held, while the gain at the top also counts what was sold, income and cash, so the two numbers don't read as a contradiction. It mirrors Realized P&L's total. Each row carries its P&L in money from md up. An open row sits under the heading Since purchase, since nothing in it follows the period. It leads with its results, then quiet facts, then the same Ledger Realized P&L uses, so an asset's record reads the same open or closed.
- Grouped by asset class. Each group starts with a muted row giving the class name, its share of the portfolio, its value, its P&L and its returns. The band is the full muted tone, and the class name and its numbers are in 600 weight at the rows' size, so a parent always reads louder than the holdings it sums. Below md the share sits under the class name, as an asset's name sits under its ticker. The P&L is the sum of the rows. The return is measured on the class as one pot, never averaged from the rows. Cash moves as its currencies did, each weighted by what it's worth now.
- **Asset cell (ticker headline, name and specs as subtitle).** The ticker leads in 500 weight, as in THYAO, TTE, QQQM, BTC, USDTRY, EURTRY, TRY, and Outpace's own gold codes GAUTRY, CEYREK, CUMHURIYET, BILEZIK22. The headline is the bare symbol, without the market prefix. Below it, in 12px muted text, come the name and specs in the active language (for example GAUTRY over "Gram gold · 24 karat", USDTRY over "US dollar"), then the freshness dot and age if the source is old or failed. A deposit has no ticker, so it leads with its name ("32-day deposit") and puts rate and maturity in the subtitle.
- **Columns.** Asset, Value, P&L, Return, After inflation, all in the chosen currency. P&L shows from md up. A class's total sits under Value. P&L and the returns cover the chosen period, so their headers name it (P&L · Today). Before a day's first price arrives, and over a weekend, Today shows the last day that had prices and names it instead (P&L · 5 Nov), here and on the return figures above. Since purchase, the headers drop the period and Return reads Total return. Today and 1W hide After inflation, since a day or a week of inflation can't be told apart from the return. The rule holds across the page: on those periods the headline shows Return alone, and inflation leaves the race and the chart. Quantity and price live in the opened row, so the list stays scannable.
- **Opening a row.** The whole row is a button (click, Enter or Space) with a chevron that turns 90°. The open row takes the half muted fill, lighter than a class band so it never reads as a parent, and a detail row appears below it.
- **Detail row.** Results first, which are P&L, Total return, After inflation and the two yearly rates when they exist. Then quantity, price, cost basis, average cost, first purchase and source, then the trades. Foreign currencies show Bid, Ask and Spread in place of Price. Gold has one price.

### Investments
- A broker-style list on its own page. The total leads in 30px semibold, under a muted label naming the currency with a small pair of arrows. The figure label, also with arrows, leads the line below at a fixed width, and the move follows it, so the label stays under the pointer whatever it shows and taps can follow each other. The arrows are the one cue that a label changes when tapped, and the label itself is the target.
- Every move carries a small drawn triangle, up for a gain and down for a loss, in the figure's own color, so the direction reads without color. A move too small to name gets none.
- Every class gets a card of its own. From md up the cards fill two columns in order, down the first and then the second, and on a phone they stack. US stocks come first until the user arranges them with **Reorder**, at the right of the total, which puts up and down arrows in each card's band. A card's band is also its handle: dragged, the card takes the place of the card under the pointer at once. Until it's let go it is drawn faded inside a dashed outline, which marks where it will land, and a small label with its name follows the pointer. A mouse can drag at any time, and a finger only while **Reorder** is on, so a swipe that starts on a band still scrolls. A click or tap on a band folds its card down to the band, which still shows the class's value, share and move. A small chevron before the name points right when folded and down when open. While **Reorder** is on, a tap doesn't fold. This order is the page's own and leaves the overview's alone. Each card opens with a muted band (name in semibold with its share under it, value in semibold with its move under it), and its holdings sit indented beneath in smaller type, so a parent never reads like its children.
- A holding is its ticker with its price under it on the left, and its money with its percent under it on the right, colored by The Figures Only Rule. In Qty mode the right side shows a bare count (grams for gold sold by weight) over the value.

### Reorder mode
- An outline **Reorder** button sits at the right of the holdings controls. While it is on, each class row and holding row gets up and down arrow buttons. On phones the return column hides and the arrows grow to comfortable touch targets. Arrows, not dragging, so it works the same with a finger, a mouse and a keyboard.

### Worth knowing
- Plain muted sentences between the chart and Holdings, never an alert, because too much in one place isn't an error. Shown only when a limit is passed.

### Target allocation
- A card between Holdings and Realized P&L, only once targets exist. One table of class, now, target and what to do, the furthest from target first. Buy and Sell stay in the foreground colour, because they're steps, not gains or losses. The form lives in Settings above the warning limits, with today's share as each box's placeholder.

### Realized P&L
- A card under Holdings, hidden until something is sold. It has the total, each year and all trading fees, then one flat table with a row per sell, newest first, showing asset, date, quantity, price, sold for, cost basis, P&L and return. Ten rows show until Show all. Headers sort, each with a faint arrow that strengthens on the active one, and the total and each year are toggles that filter the rows. Tickers carry a resting hairline underline, because they're the way in and need no colour. Below md, date, quantity, price and total stack under the asset, and a Sort menu with five orders names the current one.
- A ticker, or the asset menu, opens its History in the same card. It shows the name, Realized P&L, Bought, Sold and Still held, then a fixed newest-first ledger with Held after on every row. It doesn't sort, because each row follows from the one below it. Buy is green and Sell is red, on the owner's request, the one place these colours mark a side and not a result. A balance change stays neutral. Balance changes appear here and not in the statement, so the statement's rows still add up to Total. Focus moves to the heading and back to the asset menu, so it never falls off the page.

### Gain chart
- Hand-drawn SVG beside one list of lines, which is also its legend, its readout and its controls. The list sits to the right from lg, and in two columns below. A line that's on has a line key in its colour, foreground text and its value on the day under the pointer. A line that's off keeps its key's shape in faded gray, with muted text and no value, and isn't drawn. Hovering its name draws it as a preview. Those are the only two states. The caption under the chart is one line. On a phone the list sits below the plot, so a tapped day also shows the portfolio's gain beside the date.
- The portfolio is the heavy line in the foreground colour, and every line is a gain: value less the money put in, so zero is break-even and a deposit doesn't move a line. Higher is better. A chart of the portfolio minus each alternative was tried and read as the alternative falling, so each line stays the thing it names. The chart starts once a tenth of the money has gone in. Hovering a line or its row fades the others, and clicking either switches it. Until the owner switches one, the chart starts with what the race says: the portfolio, inflation, and every option that beat it.

### Update panel
- Every row but a term deposit, once opened, has an outline **Update** button. It opens a panel inside the row, separated by a hairline, never a dialog. Funds choose **What I hold** or **Price**, cash goes straight to its balance, and everything else goes straight to its price. A date, the value, what the ledger records for that date (the number Save replaces), a plain-sentence preview, then Save and Cancel. Price corrections list below with Undo.

### Transaction forms
- Two buttons open one form at a time, so the list of entries comes first. A new ledger opens Add a transaction by itself. **Set balance** takes a fund or currency, what you hold and a date, and shows what the ledger records for that date before you save. **Add a transaction** has fields that change by entry type and a solid Save. Both report inline, with a muted status line on success and loss-colored text on an error.

### Forms
- A form has one filled button, and it works from the start. Pressed too early, it says what is missing right under that field, outlines the field in red and moves the focus there. It says Saving… only when that takes long enough to notice, and it can't be pressed twice. A message such as Saved. goes away at the next change.
- Typed values are in the foreground color and only placeholders are muted, so a filled field never looks empty. On a touch screen fields are 44px tall with 16px text, because an iPhone zooms the page into anything smaller.
- The asset search is a combobox: arrows move, Enter picks, Escape or a click elsewhere closes it, and it says when nothing matches.
- A panel that takes a button's place gives the focus back when it closes, and Escape cancels it.
- Leaving a form with something typed in it asks first, in a line under the menu, with **Keep editing** and **Leave without saving**. It covers the menu, Back, another form and another entry. Closing the tab is the one time the browser's own dialog appears, because only it can ask then. Otherwise what can be undone is done at once with an Undo, and what can't is asked in place.
- The interface follows Vercel's Web Interface Guidelines, except where this document says otherwise. Headings and buttons are in sentence case, not Title Case.

### Transaction list
- A search box and a type menu sit over the list, and the count above them reads "12 of 310 entries" while either is in use. A removed entry goes at once, with no question, and stays in its place, muted and struck through, with an outline **Undo** where its buttons were, until an entry is added or changed. Several can wait at the same time. What happened to an entry, a refusal included, is said on its own row, and leaving an edit goes back to that row.

### Freshness dot
- 6px circle, 6px gap, then a 12px muted label. Colors follow The One Dot Scale Rule.
- When a source that prices something held is behind, one dot sits under the total too, saying how many held prices are old and from when (2 prices from 7 Nov). The warning further down names them.

### Offline line
- One full-width line under the top bar on the warning background, in the same place as the server-down line, saying when the numbers are from. It leaves by itself once the server answers.

### Update line
- One full-width muted line under the top bar, saying which version is ready, with an outline **Restart to update** button. Muted, not amber, because nothing is wrong. While Outpace restarts, and after **Quit Outpace** in Settings, a short centered message takes the page's place.

### Settings
- The fourth page, for what is set once. One narrow column of cards, in this order: Alpaca keys, Target allocation, Warning limits, then Outpace with its version, the start switch and Quit. The last two show only in a downloaded copy. No other page has a footer of settings, so each one lives in one place. The eye, language and theme stay in the top bar.
- The keys card says whether the keys are in use or refused, never shows them, and offers Replace and Remove. Remove asks in place, never in a dialog, and says what stops and what stays. A warning about US prices that stopped for want of keys links here.

### Crash screen
- A short centered message that the data is safe, with a filled Reload button, in place of a blank page.

### Top bar
- An eye button in the top bar, beside the language and theme controls, hides every amount on every page, as banking apps do. It masks in the formatter, so a money figure, a quantity and a chart axis label all read as dots with their currency sign, and percentages stay. The state is per device, because hiding is about who can see this screen.
- Sticky, 56px, page background, bottom border. Wordmark "Outpace" in 600 with tight tracking, then nav, then on the right the Sample data badge, EN/TR toggle and theme menu.

## Do's and Don'ts

### Do:
- **Do** use stock shadcn/ui components and the existing tokens before writing anything custom.
- **Do** keep green and red on figures, apart from the exceptions in The Figures Only Rule, and show the return and the return after inflation in the chosen currency.
- **Do** show how old a price is where it's in doubt, with a dot and age on an old or failed row, the age in the opened row, and every source at the foot of the page.
- **Do** lead a holding with its ticker (ticker headline, name and specs as subtitle). Only a deposit, which has no ticker, leads with its name.
- **Do** check every screen at 360px and in both themes and both languages.

### Don't:
- **Don't** use amber for anything but The Amber Means Take Care Rule.
- **Don't** use the chart colours off the chart.
- **Don't** add bid, ask or spread columns to the table. They belong in the opened row, and only where a source gives a spread.
- **Don't** add uppercase kickers, eyebrows, gradients, or decorative color.
- **Don't** bring back the exchange-board look of the rejected Portföy design.
