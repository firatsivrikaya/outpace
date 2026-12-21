import { useEffect, useState } from 'react';
import type { Order, View } from '../../../shared/view.ts';
import { api } from './api.ts';

const same = (a: Order, b: Order) => (['classes', 'holdings', 'sections', 'folded'] as const).every((k) => a[k].join() === b[k].join());

// The view with the order the user has just set. The server's copy arrives a moment later, and until it does every
// page must show, and build on, the new one.
export function useOrder(view: View | null, reload: () => unknown) {
  const [mine, setMine] = useState<Order | null>(null);

  useEffect(() => {
    if (view && !view.sample) {
      setMine((order) => (order && same(order, view.order) ? null : order));
    }
  }, [view]);

  const save = (order: Order) => {
    setMine(order);
    if (!view?.sample) {
      // An order that couldn't be saved goes back to the one that was.
      void api
        .setOrder(order)
        .catch(() => setMine((latest) => (latest === order ? null : latest)))
        .then(reload);
    }
  };

  return [view && mine ? { ...view, order: mine } : view, save] as const;
}
