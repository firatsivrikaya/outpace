import { CLASSES, type AllocationView, type ClassId, type HoldingView, type Limits, type RiskView, type Targets } from '../shared/view.ts';

export const DEFAULT_LIMITS: Limits = { holding: 0.25, cls: 0.5, currency: 0.6 };

// What a holding's value really moves with. Gold is its own thing: it's priced in dollars but isn't money.
const MOVES_WITH: Record<ClassId, string | null> = { gold: 'GOLD', fx: null, deposit: null, fund: 'TRY', bist: 'TRY', crypto: 'USD', us: 'USD' };

function over(shares: Map<string, number>, total: number, limit: number) {
  return [...shares].map(([what, value]) => ({ what, share: value / total })).filter((x) => x.share > limit);
}

function add(shares: Map<string, number>, key: string, value: number) {
  shares.set(key, (shares.get(key) ?? 0) + value);
}

// Cash isn't a position that can go bad on its own, so it only counts towards its currency.
export function risksOf(holdings: Pick<HoldingView, 'id' | 'ticker' | 'cls' | 'unit' | 'quote' | 'value'>[], home: string, limits: Limits): RiskView[] {
  const worth = holdings.filter((h) => h.value[home] > 0);
  const total = worth.reduce((sum, h) => sum + h.value[home], 0);
  if (total <= 0) {
    return [];
  }
  const single = new Map<string, number>();
  const classes = new Map<string, number>();
  const currencies = new Map<string, number>();
  for (const h of worth) {
    const value = h.value[home];
    add(currencies, MOVES_WITH[h.cls] ?? h.quote, value);
    if (h.cls !== 'fx') {
      add(classes, h.cls, value);
      add(single, h.id, value);
    }
  }
  const risks: RiskView[] = [
    ...over(single, total, limits.holding).map((x) => ({ ...x, what: worth.find((h) => h.id === x.what)!.ticker, kind: 'holding' as const, limit: limits.holding })),
    ...over(classes, total, limits.cls).map((x) => ({ ...x, kind: 'class' as const, limit: limits.cls })),
    ...over(currencies, total, limits.currency).map((x) => ({ ...x, kind: 'currency' as const, limit: limits.currency })),
  ];
  return risks.sort((a, b) => b.share - b.limit - (a.share - a.limit));
}

// Every class that's held or has a target, the furthest from its target first. Each amount is in its own currency,
// so the page can follow the currency toggle.
export function allocationOf(holdings: Pick<HoldingView, 'cls' | 'value'>[], targets: Targets, home: string, display: string[]): AllocationView[] {
  const worth = holdings.filter((h) => h.value[home] > 0);
  const sum = (list: typeof worth, ccy: string) => list.reduce((total, h) => total + h.value[ccy], 0);
  const total = sum(worth, home);
  return CLASSES.filter((cls) => targets[cls] !== undefined || worth.some((h) => h.cls === cls))
    .map((cls) => {
      const inClass = worth.filter((h) => h.cls === cls);
      const target = targets[cls] ?? 0;
      return {
        cls,
        share: total > 0 ? sum(inClass, home) / total : 0,
        target,
        change: Object.fromEntries(display.map((c) => [c, target * sum(worth, c) - sum(inClass, c)])),
      };
    })
    .sort((a, b) => Math.abs(b.target - b.share) - Math.abs(a.target - a.share));
}
