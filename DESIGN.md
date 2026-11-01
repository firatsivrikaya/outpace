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
typography:
  display:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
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
  card-inset-phone: "12px"
  grid-gap: "16px"
  grid-gap-phone: "12px"
  section: "24px"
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

# Design System: Outpace

## Overview

**Creative North Star: "The Category Standard, Done Cleanly"**

Outpace uses stock shadcn/ui components on the shadcn neutral palette, held to the craft level of the Linear and Vercel dashboards. Nothing on the screen is bespoke. Cards, tables, toggle groups, badges, an alert and a dropdown menu do all the work. The product's own ideas carry the page: the three returns (TRY, USD, real) and the benchmark verdicts against Turkish CPI, the S&P 500 and the Nasdaq 100.

The page is dense but calm. Grays do the structure, and color is kept for meaning: green and red on figures, amber for an old price. Every number uses tabular figures so columns line up. Light and dark are equal themes. The theme follows the device by default, and a menu in the top bar can fix it to light or dark.

**Key Characteristics:**
- Stock shadcn/ui components with the neutral palette, light and dark.
- Geist for everything, tabular figures on by default.
- Color only where it carries meaning: gain, loss, freshness, stale-price alert.
- Thin borders and near-flat cards; depth comes from tone, not shadow.
- One layout from 360px phones to wide desktops, with a bottom nav on phones.

## Colors

A neutral gray scale with three semantic hues (green, red, amber) that never appear as decoration.

### Primary
- **Near Black / Near White** (primary, primary-dark): the strongest neutral. Used by the selection highlight and any default (filled) button. The overview screen itself has no filled button.

### Semantic
- **Gain Green** (gain, gain-dark): positive returns and how far the portfolio is ahead of a benchmark. Also the dot for a live price.
- **Loss Red** (loss, loss-dark): negative returns and how far the portfolio is behind a benchmark. Also the dot for a failed source.
- **Stale Amber** (warn, warn-bg, warn-border and their dark versions): the old-prices alert (tinted background, border, warning icon) and the dot for an old price. Nothing else.

### Neutral
- **Background** (background, background-dark): page and top bar. The dark page is gray 0.145.
- **Card** (card, card-dark): same as the page in light; one step lighter (0.18) in dark so cards separate.
- **Muted** (muted, muted-dark): asset-class group rows (at 50%), row hover and the open row, the active nav button.
- **Muted Foreground** (muted-foreground, muted-foreground-dark): secondary text, subtitles, prices in the table, benchmark returns, timestamps. Darkened to 0.52 in light and lightened to 0.72 in dark, from the shadcn defaults, for legibility at 12px. Also the gray "waiting" dot at 50% opacity.
- **Border / Input** (border, input and dark versions): every hairline: card edges, table rows, outline buttons and toggles. In dark these are white at 10% and 15%.
- **Ring** (ring, ring-dark): focus rings, at 50% opacity, 3px.

### Named Rules
**The Figures Only Rule.** Green and red color figures, never surfaces, icons, borders or headings. A return is green above +0.05%, red below −0.05%, and plain foreground in between. Negative numbers use a true minus sign (−).

**The Amber Means Old Rule.** Amber marks an old price and nothing else: the stale-price alert and the "old" freshness dot.

**The One Dot Scale Rule.** Price freshness has one scale, used everywhere a price age appears (holding rows, price sources): green live, gray waiting, amber old, red failed. The dot is a 6px circle next to a short muted label; the label always says the age in words, so color is never the only signal.

## Typography

**Body Font:** Geist Variable (with ui-sans-serif, system-ui)

**Character:** One neutral grotesque at a few weights. Hierarchy comes from size and weight (400, 500, 600), with slight negative tracking on the large figures. `font-feature-settings: 'tnum'` is set on the body, so every figure is tabular.

### Hierarchy
- **Display** (600, 1.875rem, tight tracking): the summary row's figures, 1.25rem on phones. The total itself is 3.75rem, 2.25rem on phones.
- **Chart text** (11px): axis labels inside the chart, the only text below 12px.
- **Headline** (600, 1.5rem, tight tracking): the page title.
- **Title** (600, 1rem, line-height 1): card titles (Holdings, Benchmarks, Price sources) and the wordmark.
- **Body** (400 or 500, 0.875rem): table cells, descriptions, alert text. Holding names and values use 500.
- **Label** (400 or 500, 0.75rem): subtitles, freshness labels, group rows, detail labels, the footnote, badges.

### Named Rules
**The Sentence Case Rule.** No uppercase labels, no letter-spaced small caps, no kicker text above headings. Labels are sentence case at 12px in the muted color.

## Layout

A centered column, max 1280px (max-w-7xl), with 16px side padding on phones and 24px from 640px up. Sections stack with 32px between them.

Order on the page: top bar, the total with the currency and period toggles, one hairline row of the return and the return after inflation, then the ranked list of where else the money could have gone, a warning only when a source is behind, the value chart, holdings at full width, then a footer with the sources that aren't live, all of them behind a disclosure, and a footnote.

**Breakpoints** (Tailwind defaults):
- **sm (640px):** period toggle shows full labels (Today, 1W, ... Since purchase) and sits to the right of the title; below it, the toggle is a six-column grid under the title with short labels. Card insets grow from 12px to 24px; card gap from 12px to 16px.
- **md (768px):** the nav moves from the bottom bar into the top bar. The holdings table shows both return columns, and the return toggle hides.
- **lg (1024px):** the summary row goes from two across on two lines to four across, and the toggles sit to the right of the total.
- **xl (1280px):** the opened row's detail grid goes to six columns (two on phones, three from sm).

### Named Rules
**The Verdict First Rule.** The returns and the ranked list sit directly under the total, above everything else, at every width.

**The Phone Bottom Nav Rule.** Below md, the nav is a fixed bottom bar with a top border, small text and safe-area padding; the page gets 80px bottom padding so it never covers content.

**The One Return Column Rule.** Below md, the holdings table shows Asset, Value and one return column. A Return / After inflation toggle in the Holdings card header picks which one.

## Elevation & Depth

Nearly flat. Cards carry the stock shadcn `shadow-sm` and a 1px border; outline buttons and toggles carry `shadow-xs`. Depth otherwise comes from tone: muted group rows, the muted open row, and in dark a card one step lighter than the page. Only the dropdown menu floats (`shadow-md`).

### Named Rules
**The Hairline Rule.** Separation is a 1px border or a tone step. No heavy or offset shadows, no gradients.

## Shapes

Soft, small radii from one base of 10px: 6px, 8px for buttons, toggles and menus, 10px for the alert, 14px for cards. Badges and freshness dots are fully round. Tables have square rows that run edge to edge inside their card.

## Components

Stock shadcn/ui throughout. Only two small project components exist: the freshness dot and the signed figure.

### Buttons
- **Shape:** gently rounded (8px), 32px tall in the top bar.
- **Nav:** the current page is a secondary button (muted fill); the others are ghost buttons.
- **Theme menu:** a 32px outline icon button showing sun, moon or monitor, opening a radio menu (System, Light, Dark).
- **Focus:** 3px ring in the ring color at 50%.

### Toggle groups
- **Style:** outline, joined, 32px tall. The selected item takes the accent fill.
- **Uses:** language (EN / TR), period, and the phone return-column switch.

### Badges
- **Outline badge:** "Sample data" in the muted color.

### Cards
- **Corner Style:** 14px.
- **Background:** card color, 1px border, `shadow-sm`.
- **Internal Padding:** 24px.

### Stale-price alert
- Stock shadcn alert recolored with warn-bg, warn-border and an amber warning icon. Title plus a short bulleted list, one line per troubled source. Text stays foreground color.

### Holdings table
- The card opens with total Unrealized P&L, the mirror of Realized P&L's total. Each row carries its P&L in money from md up. An open row leads with its results, the only coloured figures, then quiet facts, then the same Ledger Realized P&L uses, so an asset's record reads the same open or closed.
- Grouped by asset class. Each group starts with a muted row giving the class name, its share of the portfolio and its total.
- **Asset cell (ticker headline, name and specs as subtitle):** the ticker leads in 500 weight: THYAO, TTE, QQQM, BTC, USDTRY, EURTRY, TRY, and Outpace's own gold codes GAUTRY, CEYREK, CUMHURIYET, BILEZIK22. The headline is the bare symbol, without the market prefix. Below it, in 12px muted text: the name and specs in the active language (for example GAUTRY over "Gram gold · 24 karat", USDTRY over "US dollar"), the quantity on screens below lg, then the freshness dot and age. A deposit has no ticker, so it leads with its name ("32-day deposit") and puts rate and maturity in the subtitle.
- **Columns:** Asset, Value, Return, After inflation, all in the chosen currency. A class's total sits under Value. Since purchase, Return reads Total return. Quantity and price live in the opened row, so the list stays scannable.
- **Opening a row:** the whole row is a button (click, Enter or Space) with a chevron that turns 90°. The open row takes the muted fill and a detail row appears below it.
- **Detail row:** quantity, price, cost basis, unrealized P&L, average cost, first purchase and source, then the trades. Gold and currencies show Bid, Ask and Spread in place of Price when their source gives a spread.

### Reorder mode
- An outline **Reorder** button sits at the right of the holdings controls. While it is on, each class row and holding row gets up and down arrow buttons, and rows stop opening. On phones the return column hides and the arrows grow to comfortable touch targets. Arrows, not dragging, so it works the same with a finger, a mouse and a keyboard.

### Worth knowing
- Plain muted sentences between the chart and Holdings, never an alert: too much in one place isn't an error. Shown only when a limit is passed.

### Target allocation
- A card between Holdings and Realized P&L, only once targets exist. One table of class, now, target and what to do, the furthest from target first. Buy and Sell stay in the foreground colour, because they're steps, not gains or losses. The form lives at the foot of the page beside the warning limits, with today's share as each box's placeholder.

### Realized P&L
- A card under Holdings, hidden until something is sold: the total, then each year, then one flat table with a row per sell, newest first: asset, date, quantity, price, sold for, cost basis, P&L and return. Ten rows show until Show all. Headers sort, each with a faint arrow that strengthens on the active one, and the total and each year are toggles that filter the rows. Tickers carry a resting hairline underline, because they're the way in and need no colour. Below md, date, quantity, price and total stack under the asset, and a Sort menu names the current order.
- A ticker, or the asset menu, opens its History in the same card: name, Realized P&L, Bought, Sold and Still held, then a fixed newest-first ledger with Held after on every row. It doesn't sort, because each row follows from the one below it. Buy is green and Sell is red, on the owner's request, the one place these colours mark a side and not a result. A balance change stays neutral. Balance changes appear here and not in the statement, so the statement's rows still add up to Total. Focus moves to the heading and back to the asset menu, so it never falls off the page.

### Gain chart
- Hand-drawn SVG beside one list of lines, which is also its legend, its readout and its controls: to the right from lg, in two columns below. A line that's on has a line key in its colour, foreground text and its value on the day under the pointer. A line that's off keeps its key's shape in faded gray, with muted text and no value, and draws as a hairline in the border colour. Those are the only two states.
- The portfolio is the one heavy line in the foreground colour, so black in light mode and white in dark. Every line is its gain, with the money put in taken out, because shared deposits otherwise dwarf what the money did. Zero is the one stronger rule. The rest take the chart colours. Hovering a line or its row fades the others, and clicking either switches it. Five lines start off, and on phones the two US indices do too. The scale follows the lines that are on, so an off line above it is cut at the edge. On touch, a tap on the chart reads a day and only the list switches lines.

### Update panel
- A cash or fund row, once opened, has an outline **Update** button. It opens a panel inside the row, separated by a hairline, never a dialog. Funds choose **What I hold** or **Price**; cash goes straight to its balance. A date, the value, a plain-sentence preview, then Save and Cancel. Price corrections list below with Undo.

### Transaction forms
- Two buttons open one form at a time, so the list of entries comes first. A new ledger opens Add a transaction by itself. **Set balance** takes a fund or currency, what you hold and a date. **Add a transaction** has fields that change by entry type and a solid Save. Both report inline: a muted status line on success, loss-colored text on an error.

### Freshness dot
- 6px circle, 6px gap, then a 12px muted label. Colors follow The One Dot Scale Rule.

### Offline line
- One full-width line under the top bar on the warning background, in the same place as the server-down line, saying when the numbers are from. It leaves by itself once the server answers.

### Top bar
- Sticky, 56px, page background, bottom border. Wordmark "Outpace" in 600 with tight tracking, then nav, then on the right: Sample data badge, EN/TR toggle, theme menu.

## Do's and Don'ts

### Do:
- **Do** use stock shadcn/ui components and the existing tokens before writing anything custom.
- **Do** keep green and red on figures only, and show every return in all three forms (TRY, USD, real) somewhere on the screen.
- **Do** show a freshness dot and age wherever a price appears.
- **Do** lead a holding with its ticker (ticker headline, name and specs as subtitle). Only a deposit, which has no ticker, leads with its name.
- **Do** check every screen at 360px and in both themes and both languages.

### Don't:
- **Don't** use amber for anything but an old price.
- **Don't** add bid, ask or spread columns to the table; they belong in the opened row, and only where a dealer spread exists.
- **Don't** add uppercase kickers, eyebrows, gradients, or decorative color.
- **Don't** bring back the exchange-board look of the rejected Portföy design.
