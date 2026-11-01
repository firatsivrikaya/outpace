import { useEffect, useState } from 'react';
import type { Ccy } from '../../../shared/view.ts';
import { api } from './api.ts';
import type { Format } from './format.ts';
import type { Strings } from './i18n.ts';

export type Enter = 'amount' | 'units';

// A fund's price on a day, null when there's none yet, and undefined while it loads.
export function usePriceOn(asset: string | null, day: string) {
  const [price, setPrice] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!asset || !day) {
      setPrice(undefined);
      return;
    }
    let current = true;
    setPrice(undefined);
    api
      .priceOn(asset, day)
      .then((r) => current && setPrice(r.price))
      .catch(() => current && setPrice(null));
    return () => {
      current = false;
    };
  }, [asset, day]);
  return price;
}

// What a balance will come to, in words, before it's saved.
export function holdPreview(s: Strings, f: Format, ccy: Ccy, by: Enter, typed: number, price: number) {
  return by === 'units' ? s.update.previewUnits(f.qty(typed), f.price(price, ccy), f.money(typed * price, ccy, 2)) : s.update.previewAmount(f.money(typed, ccy, 2), f.price(price, ccy), f.num(typed / price, 2));
}
