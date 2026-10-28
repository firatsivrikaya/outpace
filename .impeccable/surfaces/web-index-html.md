---
version: 1
slug: "web-index-html"
primary_target: "web/index.html"
related_targets: []
---

# Main screen (Overview)

Mode: Operate. A personal portfolio overview, checked often on phone and desktop. The user needs to see the total, the TRY, USD and real returns, and whether the portfolio beat TÜFE, the S&P 500 and the Nasdaq 100, then scan holdings. Required: periods from today to since purchase, price age on every holding, an EN/TR switch (English is the default), and a theme that follows the device with a manual switch. The mockup uses synthetic data only.

The user rejected the custom exchange-board world and took the standing exit: standard shadcn/ui components at the craft level of the Linear and Vercel dashboards.

## Direction contract

THESIS: Outpace's overview is the category standard done cleanly. Stock shadcn/ui cards, tables, toggle groups and badges, with nothing bespoke. The product's own ideas, the three returns and the benchmark verdicts, carry it.

OWN-WORLD: The shadcn neutral palette in light and dark, chosen by the device. Geist and Geist Mono. Gains are green and losses red, on figures only. Amber is used only for the stale-price alert. Status dots mark price freshness: green live, gray waiting, amber old, red failed.

STORY: The visitor reads the total and the three returns, sees whether they beat CPI, the S&P 500 and the Nasdaq 100, notices which prices are old, and opens a holding for its spread, cost and source.

FIRST VIEWPORT: Top bar with the Outpace wordmark, nav, sample badge, EN/TR toggle and theme menu. Below it, the page title with the period toggle group on the right, then four stat cards (total, TRY, USD, real). Then the old-prices alert. Then a two-thirds holdings table grouped by asset class, and a one-third column holding the benchmarks table and the price-sources card. On phones the nav moves to a bottom bar, and the holdings table shows one return column picked with a toggle.

FORM: Canon (standing exit), the category standard at full fidelity against Linear and Vercel. seed:a83eab577eb5d850.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
