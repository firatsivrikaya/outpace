import { describe, expect, it } from 'vitest';
import { addEntry, clearPrice, editEntry, heldOn, removeEntry, restoreEntry, sellableOn, setBalance, setPrice } from './entries.ts';
import { openLedger, openMarket } from './db.ts';
import { priceOn } from './pricing.ts';
import type { Asset, AssetId, Day } from './domain.ts';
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

describe('taking back a removal', () => {
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(stock);
    addEntry(market, ledger, trade('buy', '2026-01-05', 2), 'a');
    addEntry(market, ledger, trade('sell', '2026-02-02', 2), 'b');
    addEntry(market, ledger, trade('buy', '2026-02-02', 1), 'c');
    return { market, ledger };
  };

  it('puts the entry back where it was', () => {
    const { market, ledger } = setup();
    const before = ledger.transactions();
    removeEntry(market, ledger, 'b');
    expect(ledger.transactions()).toHaveLength(2);
    restoreEntry(market, ledger, 'b');
    expect(ledger.transactions()).toEqual(before);
  });

  it('refuses a sale whose shares have been sold since, and leaves it removed', () => {
    const { market, ledger } = setup();
    removeEntry(market, ledger, 'b');
    addEntry(market, ledger, trade('sell', '2026-01-20', 2), 'd');
    expect(() => restoreEntry(market, ledger, 'b')).toThrow("so you can't sell 2");
    expect(ledger.transactions().map((t) => t.id)).toEqual(['a', 'd', 'c']);
  });

  it('refuses an entry that was edited, or was never removed', () => {
    const { market, ledger } = setup();
    editEntry(market, ledger, 'c', trade('buy', '2026-02-02', 3), 'c2');
    expect(() => restoreEntry(market, ledger, 'c')).toThrow('no longer exists');
    expect(() => restoreEntry(market, ledger, 'a')).toThrow('no longer exists');
    expect(ledger.transactions()).toHaveLength(3);
  });
});

describe('the most that can be sold on a day', () => {
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(stock);
    addEntry(market, ledger, trade('buy', '2026-01-05', 100), 'a');
    const sellable = (day: string, without?: string) => sellableOn(market, ledger.transactions(), stock.id, day as Day, without);
    return { market, ledger, sellable };
  };

  it('leaves out what was bought later, and is nothing before the first buy', () => {
    const { market, ledger, sellable } = setup();
    addEntry(market, ledger, trade('buy', '2026-06-01', 50), 'b');
    expect([sellable('2026-01-02'), sellable('2026-03-02'), sellable('2026-06-01')]).toEqual([0, 100, 150]);
  });

  it('keeps back what a later sale needs, and that much is accepted', () => {
    const { market, ledger, sellable } = setup();
    addEntry(market, ledger, trade('sell', '2026-04-01', 40), 'b');
    addEntry(market, ledger, trade('buy', '2026-06-01', 50), 'c');
    expect(sellable('2026-03-02')).toBe(60);
    addEntry(market, ledger, trade('sell', '2026-03-02', 60), 'd');
    expect(sellable('2026-03-02')).toBe(0);
  });

  it('counts a split between the day and the later sale', () => {
    const { market, ledger, sellable } = setup();
    market.putPoints(splitsOf('ABC'), [{ day: '2026-03-20' as never, bid: 10 }]);
    addEntry(market, ledger, trade('sell', '2026-04-01', 400), 'b');
    expect(sellable('2026-03-02')).toBe(60);
  });

  it('leaves out the sale being edited', () => {
    const { market, ledger, sellable } = setup();
    addEntry(market, ledger, trade('sell', '2026-04-01', 100), 'b');
    expect([sellable('2026-04-01'), sellable('2026-04-01', 'b')]).toEqual([0, 100]);
  });
});

describe('adding up fractional shares', () => {
  // Made-up 9-decimal quantities whose float sum misses by 1.8e-15.
  const buys = [0.000273923, 4.603822585, 1.446186277, 1.052754617, 3.646853309, 2.663571521];

  it('reads a full sale as exactly 0, and a later buy as exactly what was bought', () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(stock);
    buys.forEach((qty, i) => addEntry(market, ledger, trade('buy', `2026-01-0${i + 1}`, qty), `b${i}`));
    addEntry(market, ledger, trade('sell', '2026-02-02', 13.413462232), 's');
    expect(Object.is(heldOn(market, ledger.transactions(), stock.id, '2026-02-02' as Day), 0)).toBe(true);
    addEntry(market, ledger, trade('buy', '2026-03-02', 13), 'c');
    expect(heldOn(market, ledger.transactions(), stock.id, '2026-03-02' as Day)).toBe(13);
  });
});

describe('setting a fund\'s balance', () => {
  const fund: Asset = { id: 'TEFAS:GTL' as AssetId, market: 'TEFAS', symbol: 'GTL', quote: 'TRY', unit: 'share', names: { en: 'GTL', tr: 'GTL' }, priceSeries: 'TEFAS:GTL' };
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(fund);
    market.putPoints('TEFAS:GTL', [{ day: '2026-01-05' as never, bid: 2 }, { day: '2026-01-06' as never, bid: 2.5 }]);
    addEntry(market, ledger, { kind: 'buy', day: '2026-01-05', ccy: 'TRY', asset: fund.id, qty: 100, price: 2, fee: 0, funding: 'external' }, 'a');
    return { market, ledger };
  };
  const set = ({ market, ledger }: ReturnType<typeof setup>, amount: number) => setBalance(market, ledger, { asset: fund.id, day: '2026-01-06', amount }, 'b');

  it('takes spending out at the day\'s price, as money leaving: ₺250 held, set to ₺200, sells 20 units', () => {
    expect(set(setup(), 200)).toMatchObject({ kind: 'sell', qty: 20, price: 2.5, funding: 'external', broker: 'balance' });
  });

  it('adds new money as outside money: ₺250 held, set to ₺300, buys 20 units', () => {
    expect(set(setup(), 300)).toMatchObject({ kind: 'buy', qty: 20, funding: 'external' });
  });

  it('takes a quantity as it stands: 100 units held, set to 90, sells 10', () => {
    const s = setup();
    expect(setBalance(s.market, s.ledger, { asset: fund.id, day: '2026-01-06', units: 90 }, 'b')).toMatchObject({ kind: 'sell', qty: 10, funding: 'external' });
  });

  it('records nothing when the balance already matches', () => {
    const s = setup();
    expect(set(s, 250)).toBeNull();
    expect(s.ledger.transactions()).toHaveLength(1);
  });

  it('refuses anything but a fund', () => {
    const s = setup();
    expect(() => setBalance(s.market, s.ledger, { asset: 'NASDAQ:ABC', day: '2026-01-06', amount: 5 }, 'b')).toThrow('Only funds and cash');
  });
});

describe('correcting a fund\'s price', () => {
  const fund: Asset = { id: 'TEFAS:ABC' as AssetId, market: 'TEFAS', symbol: 'ABC', quote: 'TRY', unit: 'share', names: { en: 'ABC', tr: 'ABC' }, priceSeries: 'TEFAS:ABC' };
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(fund);
    market.putPoints('TEFAS:ABC', [{ day: '2026-01-05' as never, bid: 2 }, { day: '2026-01-06' as never, bid: 2.4 }]);
    addEntry(market, ledger, { kind: 'buy', day: '2026-01-05', ccy: 'TRY', asset: fund.id, qty: 100, price: 2, fee: 0, funding: 'external' }, 'a');
    return { market, ledger };
  };
  const balance = ({ market, ledger }: ReturnType<typeof setup>) => setBalance(market, ledger, { asset: fund.id, day: '2026-01-06', amount: 200 }, 'b');

  it('uses the corrected price: 100 units at ₺2.50, set to ₺200, sells 20', () => {
    const s = setup();
    setPrice(s.ledger, { asset: fund.id, day: '2026-01-06', price: 2.5 });
    expect(balance(s)).toMatchObject({ kind: 'sell', qty: 20, price: 2.5 });
  });

  it('goes back to the source when the correction is cleared', () => {
    const s = setup();
    setPrice(s.ledger, { asset: fund.id, day: '2026-01-06', price: 2.5 });
    clearPrice(s.ledger, { asset: fund.id, day: '2026-01-06' });
    expect(balance(s)).toMatchObject({ price: 2.4 });
  });

  it('refuses a price of zero, and takes one for anything but cash and deposits', () => {
    const s = setup();
    expect(() => setPrice(s.ledger, { asset: fund.id, day: '2026-01-06', price: 0 })).toThrow('above zero');
    expect(() => setPrice(s.ledger, { asset: fund.id, day: '2026-01-06', price: null })).toThrow('above zero');
    expect(() => setPrice(s.ledger, { asset: fund.id, day: '2026-01-06', price: Infinity })).toThrow('above zero');
    expect(() => setPrice(s.ledger, { asset: fund.id, day: '2026-01-06', price: '7' })).toThrow('above zero');
    expect(() => setPrice(s.ledger, { asset: 'CASH:TRY', day: '2026-01-06', price: 5 })).toThrow('no price to set');
    expect(() => setPrice(s.ledger, { asset: 'DEPOSIT:X1', day: '2026-01-06', price: 5 })).toThrow('no price to set');
    expect(() => setPrice(s.ledger, { asset: 'NASDAQ:ABC', day: '2026-01-06', price: 5 })).not.toThrow();
  });
});

describe('editing an entry', () => {
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(stock);
    addEntry(market, ledger, trade('buy', '2026-01-05', 10), 'a');
    addEntry(market, ledger, trade('sell', '2026-02-02', 6), 'b');
    return { market, ledger };
  };

  it('replaces the entry, keeping its broker', () => {
    const { market, ledger } = setup();
    editEntry(market, ledger, 'a', trade('buy', '2026-01-05', 12), 'c');
    expect(ledger.transactions().map((t) => t.id)).toEqual(['c', 'b']);
    expect(ledger.transactions()[0]).toMatchObject({ qty: 12, broker: 'manual' });
  });

  it('lets a sale be edited up to what was held, not counting its old self', () => {
    const { market, ledger } = setup();
    editEntry(market, ledger, 'b', trade('sell', '2026-02-02', 10), 'c');
    expect(ledger.transactions()[1]).toMatchObject({ id: 'c', qty: 10 });
  });

  it('refuses a smaller buy that would leave a later sale with too little, and changes nothing', () => {
    const { market, ledger } = setup();
    expect(() => editEntry(market, ledger, 'a', trade('buy', '2026-01-05', 4), 'c')).toThrow('too little');
    expect(ledger.transactions().map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('says so when the entry is gone', () => {
    const { market, ledger } = setup();
    expect(() => editEntry(market, ledger, 'x', trade('buy', '2026-01-05', 4), 'c')).toThrow('no longer exists');
  });
});

describe('keeping the history possible', () => {
  const setup = () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    market.putAsset(stock);
    addEntry(market, ledger, trade('buy', '2026-01-05', 10), 'a');
    addEntry(market, ledger, trade('sell', '2026-03-02', 10), 'b');
    return { market, ledger };
  };
  const cash = (kind: string, ccy: string, day = '2026-02-02') => ({ kind, day, ccy, amount: 5 });

  it('refuses a backdated sale that leaves a later sale short', () => {
    const { market, ledger } = setup();
    expect(() => addEntry(market, ledger, trade('sell', '2026-02-02', 5), 'c')).toThrow('too little');
  });

  it('refuses to delete a buy a sale depends on, and keeps it', () => {
    const { market, ledger } = setup();
    expect(() => removeEntry(market, ledger, 'a')).toThrow('too little');
    expect(ledger.transactions()).toHaveLength(2);
  });

  it('says so when deleting an entry that has gone', () => {
    const { market, ledger } = setup();
    editEntry(market, ledger, 'a', trade('buy', '2026-01-05', 12), 'c');
    expect(() => removeEntry(market, ledger, 'a')).toThrow('no longer exists');
  });

  it('refuses a currency with no rates, a date after today and a mistyped year', () => {
    const { market, ledger } = setup();
    expect(() => addEntry(market, ledger, cash('deposit', 'GBP'), 'c')).toThrow('rates for');
    expect(() => setBalance(market, ledger, { ccy: 'XYZ', day: '2026-02-02', amount: 1 }, 'c')).toThrow('rates for');
    expect(() => addEntry(market, ledger, cash('deposit', 'TRY', '2999-01-01'), 'c')).toThrow('between');
    expect(() => addEntry(market, ledger, cash('deposit', 'TRY', '0202-01-05'), 'c')).toThrow('between');
  });

  it('refuses a deposit that runs past ten years', () => {
    const { market, ledger } = setup();
    expect(() => addEntry(market, ledger, { kind: 'depositOpen', day: '2026-01-05', ccy: 'TRY', amount: 100, rate: 0.4, tax: 0, matures: '9999-01-01', funding: 'external' }, 'c')).toThrow('ten years');
  });

  it('refuses a blank or missing balance instead of reading it as zero', () => {
    const { market, ledger } = setup();
    for (const amount of ['', '   ', false, [], null, undefined, NaN, Infinity]) {
      expect(() => setBalance(market, ledger, { ccy: 'TRY', day: '2026-02-02', amount }, 'c')).toThrow('zero or more');
    }
  });

  it('leaves no asset behind when an entry is refused', () => {
    const { market, ledger } = setup();
    expect(() => addEntry(market, ledger, { ...trade('sell', '2026-02-02', 1), asset: 'BIST:ZZZZZ' }, 'c')).toThrow('You held 0');
    expect(market.asset('BIST:ZZZZZ')).toBeNull();
  });
});

describe('looking up a price', () => {
  it('finds a BIST stock that is not an asset yet', () => {
    const market = openMarket(':memory:');
    market.putPoints('BIST:NEW', [{ day: '2026-01-05' as never, bid: 7 }]);
    expect(priceOn(market, openLedger(':memory:'), 'BIST:NEW' as AssetId, '2026-02-02' as never)).toBe(7);
  });
});

describe('a refused entry', () => {
  it('leaves no asset behind', () => {
    const market = openMarket(':memory:');
    const ledger = openLedger(':memory:');
    expect(() => addEntry(market, ledger, { kind: 'buy', day: '2026-01-05', ccy: 'TRY', asset: 'TEFAS:ZZZ', qty: 0, price: 1, fee: 0, funding: 'external' }, 'x')).toThrow('quantity must be positive');
    expect(market.asset('TEFAS:ZZZ' as AssetId)).toBeNull();
  });
});

describe('the price a day uses', () => {
  it('takes a BIST bonus issue into account at once', () => {
    const market = openMarket(':memory:');
    market.putPoints('BIST:AAA', [{ day: '2026-10-29', bid: 100 } as never, { day: '2026-10-30', bid: 50 } as never]);
    market.putPoints('BIST:AAA:split', [{ day: '2026-10-30', bid: 2 } as never]);
    expect(priceOn(market, openLedger(':memory:'), 'BIST:AAA' as AssetId, '2026-10-30' as never)).toBe(50);
  });
});
