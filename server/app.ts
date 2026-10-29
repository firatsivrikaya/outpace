import type { Store } from './db.ts';
import { CASH_ASSETS, todayIn, type Asset, type Period } from './domain.ts';
import { cpi, CPI_SERIES } from './feeds/cpi.ts';
import { refresh, stateOf, type Feed } from './feeds/feed.ts';
import { binance, GRAM_LIVE_SERIES, gramSeries, truncgil, XAU_SERIES } from './feeds/gold.ts';
import { FX_SERIES, tcmb } from './feeds/tcmb.ts';
import { tefas } from './feeds/tefas.ts';
import type { FxSeries } from './money.ts';
import { buildReport, windowOf } from './report.ts';
import { FLAT, series, type Series } from './series.ts';

export const FEEDS: Feed[] = [tefas, tcmb, binance, truncgil, cpi];

// How each asset's price series is assembled and which source the user should see its age from. Keyed by the
// asset's price series, then by its market.
const PRICES: Record<string, { source: string | null; build(store: Store, fx: FxSeries, id: string): Series }> = {
  CASH: { source: null, build: () => FLAT },
  TEFAS: { source: tefas.id, build: (store, _fx, id) => series('step', store.points(id)) },
  'GOLD:GAUTRY': {
    source: truncgil.id,
    build: (store, fx) => gramSeries(store.points(XAU_SERIES), fx.USD, store.points(GRAM_LIVE_SERIES)),
  },
};

const pricing = (a: Asset) => PRICES[a.priceSeries] ?? PRICES[a.market];

export async function report(store: Store, period: Period, fetchFn: typeof fetch = fetch, now = Date.now()) {
  const assets = [...CASH_ASSETS, ...store.assets()];
  const txns = store.transactions();
  const today = todayIn(now);
  const { t0 } = windowOf(period, today, txns);
  const need = {
    today,
    days: [...txns.map((t) => t.day), t0, today],
    funds: assets.filter((a) => a.market === 'TEFAS').map((a) => a.symbol),
  };
  await Promise.all(FEEDS.map((f) => refresh(f, { store, fetch: fetchFn, need }, now)));

  const fx: FxSeries = { USD: series('step', store.points(FX_SERIES.USD)), EUR: series('step', store.points(FX_SERIES.EUR)) };
  const cpiSeries = series('cpi', store.points(CPI_SERIES));
  const market = {
    prices: new Map(assets.map((a) => [a.id, pricing(a).build(store, fx, a.priceSeries)])),
    fx,
    cpi: cpiSeries,
  };
  const built = buildReport(assets, txns, market, [{ id: 'cpi', ccy: 'TRY', series: cpiSeries }], period, today);
  const sources = FEEDS.map((f) => stateOf(f, store.source(f.id), now, today));
  const byId = new Map(assets.map((a) => [a.id, a]));
  return {
    ...built,
    holdings: built.holdings.map((h) => {
      const found = sources.find((s) => s.id === pricing(byId.get(h.assetId)!).source);
      return { ...h, source: found ? { id: found.id, state: found.state, asOf: found.asOf, fetchedAt: found.fetchedAt } : null };
    }),
    sources,
  };
}
