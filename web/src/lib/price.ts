import { useCallback, useEffect, useState } from 'react';
import type { Ccy } from '../../../shared/view.ts';
import { api } from './api.ts';
import type { Format } from './format.ts';
import type { Strings } from './i18n.ts';

export type Enter = 'amount' | 'units';

// An asset's answer for a day: null when there's none, and undefined while it loads.
function useOn(asset: string | null, day: string, ask: (asset: string, day: string) => Promise<number | null>, again = 0) {
  const [answer, setAnswer] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!asset || !day) {
      setAnswer(undefined);
      return;
    }
    let current = true;
    setAnswer(undefined);
    ask(asset, day)
      .then((v) => current && setAnswer(v))
      .catch(() => current && setAnswer(null));
    return () => {
      current = false;
    };
  }, [asset, day, ask, again]);
  return answer;
}

const priceOn = (asset: string, day: string) => api.priceOn(asset, day).then((r) => r.price);
const heldOn = (asset: string, day: string) => api.heldOn(asset, day).then((r) => r.qty);

export const usePriceOn = (asset: string | null, day: string) => useOn(asset, day, priceOn);
export const useHeldOn = (asset: string | null, day: string, again = 0) => useOn(asset, day, heldOn, again);

export function useSellableOn(asset: string | null, day: string, without?: string) {
  const ask = useCallback((id: string, on: string) => api.sellableOn(id, on, without).then((r) => r.qty), [without]);
  return useOn(asset, day, ask);
}

// What saving a balance replaces: cash as money, a fund as units and their worth that day.
export function heldText(f: Format, s: Strings, ccy: Ccy, held: number | null | undefined, price: number | null | undefined, isFund: boolean) {
  if (typeof held !== 'number') {
    return '';
  }
  if (!isFund) {
    return f.money(held, ccy, 2);
  }
  return typeof price === 'number' ? s.update.unitsWorth(f.qty(held), f.money(held * price, ccy, 2)) : '';
}

// What a balance will come to, in words, before it's saved.
export function holdPreview(s: Strings, f: Format, ccy: Ccy, by: Enter, typed: number, price: number) {
  return by === 'units' ? s.update.previewUnits(f.qty(typed), f.price(price, ccy), f.money(typed * price, ccy, 2)) : s.update.previewAmount(f.money(typed, ccy, 2), f.price(price, ccy), f.num(typed / price, 2));
}
