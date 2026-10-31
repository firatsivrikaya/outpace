import { describe, expect, it } from 'vitest';
import { addEntry } from './app.ts';
import { openLedger, openMarket } from './db.ts';
import type { Asset, AssetId } from './domain.ts';
import { splitsOf } from './feeds/alpaca.ts';

const stock: Asset = { id: 'NASDAQ:ABC' as AssetId, market: 'NASDAQ', symbol: 'ABC', quote: 'USD', unit: 'share', names: { en: 'ABC', tr: 'ABC' }, priceSeries: 'ALPACA:ABC' };
const trade = (kind: 'buy' | 'sell', day: string, qty: number) => ({ kind, day, ccy: 'USD', asset: stock.id, qty, price: 100, fee: 0, funding: 'external' });

describe('adding a sale', () => {
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(stock);
    addEntry(market, ledger, trade('buy', '2026-01-05', 2), 'a');
    return { market, ledger };
  };

  it('allows selling everything held', () => {
    const { market, ledger } = setup();
    addEntry(market, ledger, trade('sell', '2026-02-02', 2), 'b');
    expect(ledger.transactions()).toHaveLength(2);
  });

  it('refuses more than was held, and records nothing', () => {
    const { market, ledger } = setup();
    expect(() => addEntry(market, ledger, trade('sell', '2026-02-02', 50), 'b')).toThrow("You held 2 ABC on that day, so you can't sell 50");
    expect(ledger.transactions()).toHaveLength(1);
  });

  it('refuses a sale dated before the buy', () => {
    const { market, ledger } = setup();
    expect(() => addEntry(market, ledger, trade('sell', '2026-01-02', 1), 'b')).toThrow('You held 0 ABC');
  });

  it('counts the shares a split added', () => {
    const { market, ledger } = setup();
    market.putPoints(splitsOf('ABC'), [{ day: '2026-01-20' as never, bid: 10 }]);
    addEntry(market, ledger, trade('sell', '2026-02-02', 20), 'b');
    expect(ledger.transactions()).toHaveLength(2);
  });
});
