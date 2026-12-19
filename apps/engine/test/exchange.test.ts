import { describe, expect, it } from 'vitest';
import type { NewOrder } from '@exchange/shared';
import { Exchange, ExchangeError } from '../src/exchange';
import { MemoryTradeLog } from '../src/tradelog';

const FIXED = new Date('2026-01-02T03:04:05.000Z');

function setup() {
  const log = new MemoryTradeLog();
  const ex = new Exchange({ tradeLog: log, now: () => FIXED });
  return { ex, log };
}

function limit(side: 'buy' | 'sell', price: number, quantity: number, extra: Partial<NewOrder> = {}): NewOrder {
  return { traderId: side === 'buy' ? 'alice' : 'bob', symbol: 'ZEPH', side, type: 'limit', price, quantity, ...extra };
}

function market(side: 'buy' | 'sell', quantity: number, extra: Partial<NewOrder> = {}): NewOrder {
  return { traderId: side === 'buy' ? 'alice' : 'bob', symbol: 'ZEPH', side, type: 'market', quantity, ...extra };
}

function expectError(fn: () => unknown, code: string) {
  let caught: unknown;
  try {
    fn();
  } catch (e) {
    caught = e;
  }
  expect(caught, `expected ExchangeError ${code}`).toBeInstanceOf(ExchangeError);
  expect((caught as ExchangeError).code).toBe(code);
  expect(typeof (caught as ExchangeError).message).toBe('string');
}

describe('Exchange: symbols', () => {
  it('lists the shared symbols by default', () => {
    const { ex } = setup();
    expect(ex.symbols()).toEqual(['ZEPH', 'KORV', 'MILO']);
  });

  it('accepts a custom symbol list', () => {
    const ex = new Exchange({ symbols: ['AAA'], now: () => FIXED });
    expect(ex.symbols()).toEqual(['AAA']);
    expect(ex.book('AAA').bids).toEqual([]);
    expectError(() => ex.book('ZEPH'), 'unknown_symbol');
  });
});

describe('Exchange: resting and crossing', () => {
  it('rests a limit order that does not cross', () => {
    const { ex } = setup();
    const r = ex.submit(limit('buy', 100, 10));
    expect(r.trades).toEqual([]);
    expect(r.order).toMatchObject({
      id: 'o-1',
      traderId: 'alice',
      symbol: 'ZEPH',
      side: 'buy',
      type: 'limit',
      price: 100,
      quantity: 10,
      remaining: 10,
      status: 'open',
      seq: 1,
      createdAt: FIXED.toISOString(),
    });
    const book = ex.book('ZEPH');
    expect(book.bids).toEqual([{ price: 100, quantity: 10, orders: 1 }]);
    expect(book.asks).toEqual([]);
    expect(book.lastTradePrice).toBeNull();
  });

  it('does not match when prices do not cross', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 101, 5));
    const r = ex.submit(limit('buy', 100, 5));
    expect(r.trades).toEqual([]);
    const book = ex.book('ZEPH');
    expect(book.bids).toEqual([{ price: 100, quantity: 5, orders: 1 }]);
    expect(book.asks).toEqual([{ price: 101, quantity: 5, orders: 1 }]);
  });

  it('trades at the resting price when a buy crosses (aggressor buy)', () => {
    const { ex } = setup();
    const sell = ex.submit(limit('sell', 100, 5));
    const r = ex.submit(limit('buy', 105, 5));
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({
      id: 't-1',
      symbol: 'ZEPH',
      price: 100,
      quantity: 5,
      buyOrderId: r.order.id,
      sellOrderId: sell.order.id,
      buyTraderId: 'alice',
      sellTraderId: 'bob',
      aggressorSide: 'buy',
      timestamp: FIXED.toISOString(),
    });
    expect(r.order.status).toBe('filled');
    expect(r.order.remaining).toBe(0);
    expect(ex.getOrder(sell.order.id)?.status).toBe('filled');
    expect(ex.getOrder(sell.order.id)?.remaining).toBe(0);
    const book = ex.book('ZEPH');
    expect(book.bids).toEqual([]);
    expect(book.asks).toEqual([]);
    expect(book.lastTradePrice).toBe(100);
  });

  it('trades at the resting price when a sell crosses (aggressor sell)', () => {
    const { ex } = setup();
    const buy = ex.submit(limit('buy', 110, 5));
    const r = ex.submit(limit('sell', 90, 3));
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ price: 110, quantity: 3, aggressorSide: 'sell', buyOrderId: buy.order.id, sellOrderId: r.order.id });
    expect(ex.getOrder(buy.order.id)).toMatchObject({ remaining: 2, status: 'partially_filled' });
    expect(ex.book('ZEPH').bids).toEqual([{ price: 110, quantity: 2, orders: 1 }]);
  });

  it('crosses at exactly equal price', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 1));
    const r = ex.submit(limit('buy', 100, 1));
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]!.price).toBe(100);
  });

  it('price priority: best ask matched first regardless of arrival', () => {
    const { ex } = setup();
    const a = ex.submit(limit('sell', 103, 1));
    const b = ex.submit(limit('sell', 101, 1));
    const c = ex.submit(limit('sell', 102, 1));
    const r = ex.submit(limit('buy', 103, 3));
    expect(r.trades.map((t) => [t.sellOrderId, t.price])).toEqual([
      [b.order.id, 101],
      [c.order.id, 102],
      [a.order.id, 103],
    ]);
  });

  it('price priority: best bid matched first for incoming sell', () => {
    const { ex } = setup();
    const a = ex.submit(limit('buy', 97, 1));
    const b = ex.submit(limit('buy', 99, 1));
    const c = ex.submit(limit('buy', 98, 1));
    const r = ex.submit(limit('sell', 97, 3));
    expect(r.trades.map((t) => t.buyOrderId)).toEqual([b.order.id, c.order.id, a.order.id]);
    expect(r.trades.map((t) => t.price)).toEqual([99, 98, 97]);
  });

  it('time priority at equal price: earlier order fills first', () => {
    const { ex } = setup();
    const first = ex.submit(limit('sell', 100, 2, { traderId: 's1' }));
    const second = ex.submit(limit('sell', 100, 2, { traderId: 's2' }));
    const r = ex.submit(limit('buy', 100, 3));
    expect(r.trades.map((t) => [t.sellOrderId, t.quantity])).toEqual([
      [first.order.id, 2],
      [second.order.id, 1],
    ]);
    expect(ex.getOrder(first.order.id)?.status).toBe('filled');
    expect(ex.getOrder(second.order.id)).toMatchObject({ status: 'partially_filled', remaining: 1 });
  });

  it('partial fills across levels; limit remainder rests', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 2));
    ex.submit(limit('sell', 101, 3));
    ex.submit(limit('sell', 105, 4));
    const r = ex.submit(limit('buy', 102, 10));
    expect(r.trades.map((t) => [t.price, t.quantity])).toEqual([
      [100, 2],
      [101, 3],
    ]);
    expect(r.order).toMatchObject({ status: 'partially_filled', remaining: 5 });
    const book = ex.book('ZEPH');
    expect(book.bids).toEqual([{ price: 102, quantity: 5, orders: 1 }]);
    expect(book.asks).toEqual([{ price: 105, quantity: 4, orders: 1 }]);
    expect(book.lastTradePrice).toBe(101);
  });

  it('allows self-trades in the starter', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 1, { traderId: 'same' }));
    const r = ex.submit(limit('buy', 100, 1, { traderId: 'same' }));
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ buyTraderId: 'same', sellTraderId: 'same' });
  });

  it('keeps books per symbol separate', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 1, { symbol: 'KORV' }));
    const r = ex.submit(limit('buy', 100, 1, { symbol: 'ZEPH' }));
    expect(r.trades).toEqual([]);
    expect(ex.book('KORV').asks).toHaveLength(1);
    expect(ex.book('ZEPH').bids).toHaveLength(1);
    expect(ex.book('MILO')).toMatchObject({ symbol: 'MILO', bids: [], asks: [], lastTradePrice: null });
  });
});

describe('Exchange: market orders', () => {
  it('fully filled market order', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 2));
    ex.submit(limit('sell', 101, 2));
    const r = ex.submit(market('buy', 3));
    expect(r.order).toMatchObject({ type: 'market', price: null, status: 'filled', remaining: 0 });
    expect(r.trades.map((t) => [t.price, t.quantity])).toEqual([
      [100, 2],
      [101, 1],
    ]);
    expect(r.trades.every((t) => t.aggressorSide === 'buy')).toBe(true);
    expect(ex.book('ZEPH').asks).toEqual([{ price: 101, quantity: 1, orders: 1 }]);
    expect(ex.book('ZEPH').bids).toEqual([]);
  });

  it('market remainder is cancelled and never rests', () => {
    const { ex } = setup();
    ex.submit(limit('buy', 100, 2));
    const r = ex.submit(market('sell', 5));
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ price: 100, quantity: 2, aggressorSide: 'sell' });
    expect(r.order).toMatchObject({ status: 'cancelled', remaining: 3, price: null });
    const book = ex.book('ZEPH');
    expect(book.bids).toEqual([]);
    expect(book.asks).toEqual([]);
    expect(ex.getOrder(r.order.id)?.status).toBe('cancelled');
  });

  it('market order into an empty book is cancelled with no trades', () => {
    const { ex } = setup();
    const r = ex.submit(market('buy', 5));
    expect(r.trades).toEqual([]);
    expect(r.order).toMatchObject({ id: 'o-1', status: 'cancelled', remaining: 5, quantity: 5 });
    expect(ex.book('ZEPH').bids).toEqual([]);
  });
});

describe('Exchange: ids and seq', () => {
  it('numbers orders o-<n>, trades t-<n>, and shares one seq counter', () => {
    const { ex } = setup();
    const a = ex.submit(limit('sell', 100, 1)); // seq 1
    const b = ex.submit(limit('sell', 100, 1)); // seq 2
    const c = ex.submit(limit('buy', 100, 2)); // seq 3, trades seq 4, 5
    expect([a.order.id, b.order.id, c.order.id]).toEqual(['o-1', 'o-2', 'o-3']);
    expect([a.order.seq, b.order.seq, c.order.seq]).toEqual([1, 2, 3]);
    expect(c.trades.map((t) => t.id)).toEqual(['t-1', 't-2']);
    expect(c.trades.map((t) => t.seq)).toEqual([4, 5]);
    const d = ex.submit(limit('buy', 90, 1, { symbol: 'KORV' }));
    expect(d.order).toMatchObject({ id: 'o-4', seq: 6 });
    expect(ex.book('ZEPH').seq).toBe(6);
    expect(ex.book('MILO').seq).toBe(6);
  });

  it('book seq starts at 0 on a fresh exchange', () => {
    const { ex } = setup();
    expect(ex.book('ZEPH').seq).toBe(0);
  });

  it('rejected orders do not consume ids or seq', () => {
    const { ex } = setup();
    expectError(() => ex.submit(limit('buy', 100, 0)), 'validation_error');
    expectError(() => ex.submit(limit('buy', 100, 1, { symbol: 'NOPE' })), 'unknown_symbol');
    const r = ex.submit(limit('buy', 100, 1));
    expect(r.order).toMatchObject({ id: 'o-1', seq: 1 });
  });
});

describe('Exchange: cancel', () => {
  it('cancels an open order and removes it from the book', () => {
    const { ex } = setup();
    const r = ex.submit(limit('buy', 100, 4));
    const c = ex.cancel(r.order.id);
    expect(c).toMatchObject({ id: r.order.id, status: 'cancelled', remaining: 4 });
    expect(ex.getOrder(r.order.id)?.status).toBe('cancelled');
    expect(ex.book('ZEPH').bids).toEqual([]);
  });

  it('cancels a partially filled order, keeping its remaining', () => {
    const { ex } = setup();
    const r = ex.submit(limit('buy', 100, 4));
    ex.submit(limit('sell', 100, 1));
    const c = ex.cancel(r.order.id);
    expect(c).toMatchObject({ status: 'cancelled', remaining: 3, quantity: 4 });
    expect(ex.book('ZEPH').bids).toEqual([]);
  });

  it('cancelled order no longer matches', () => {
    const { ex } = setup();
    const r = ex.submit(limit('sell', 100, 4));
    ex.cancel(r.order.id);
    const b = ex.submit(limit('buy', 100, 1));
    expect(b.trades).toEqual([]);
  });

  it('not_found for unknown id', () => {
    const { ex } = setup();
    expectError(() => ex.cancel('o-999'), 'not_found');
    expect(ex.getOrder('o-999')).toBeUndefined();
  });

  it('not_cancellable for filled order', () => {
    const { ex } = setup();
    const s = ex.submit(limit('sell', 100, 1));
    ex.submit(limit('buy', 100, 1));
    expectError(() => ex.cancel(s.order.id), 'not_cancellable');
  });

  it('not_cancellable for already cancelled order (limit and market)', () => {
    const { ex } = setup();
    const r = ex.submit(limit('buy', 100, 1));
    ex.cancel(r.order.id);
    expectError(() => ex.cancel(r.order.id), 'not_cancellable');
    const m = ex.submit(market('buy', 1));
    expectError(() => ex.cancel(m.order.id), 'not_cancellable');
  });
});

describe('Exchange: validation', () => {
  const cases: [string, unknown][] = [
    ['quantity 0', limit('buy', 100, 0)],
    ['negative quantity', limit('buy', 100, -1)],
    ['non-integer quantity', limit('buy', 100, 1.5)],
    ['quantity too large', limit('buy', 100, 1_000_001)],
    ['missing price on limit', { traderId: 'a', symbol: 'ZEPH', side: 'buy', type: 'limit', quantity: 1 }],
    ['price 0', limit('buy', 0, 1)],
    ['negative price', limit('buy', -5, 1)],
    ['non-integer price', limit('buy', 100.5, 1)],
    ['price on market order', { ...market('buy', 1), price: 100 }],
    ['empty traderId', limit('buy', 100, 1, { traderId: '' })],
    ['bad side', { ...limit('buy', 100, 1), side: 'hold' }],
    ['bad type', { ...limit('buy', 100, 1), type: 'stop' }],
    ['string quantity', { ...limit('buy', 100, 1), quantity: '5' }],
  ];
  for (const [name, input] of cases) {
    it(`rejects ${name} with validation_error`, () => {
      const { ex } = setup();
      expectError(() => ex.submit(input as NewOrder), 'validation_error');
      expect(ex.book('ZEPH').bids).toEqual([]);
    });
  }

  it('accepts the max quantity', () => {
    const { ex } = setup();
    expect(ex.submit(limit('buy', 100, 1_000_000)).order.quantity).toBe(1_000_000);
  });

  it('rejects unknown symbol with unknown_symbol', () => {
    const { ex } = setup();
    expectError(() => ex.submit(limit('buy', 100, 1, { symbol: 'NOPE' })), 'unknown_symbol');
    expectError(() => ex.book('NOPE'), 'unknown_symbol');
  });
});

describe('Exchange: book depth', () => {
  it('aggregates levels and orders best first on both sides', () => {
    const { ex } = setup();
    ex.submit(limit('buy', 98, 1));
    ex.submit(limit('buy', 99, 2));
    ex.submit(limit('buy', 99, 3));
    ex.submit(limit('buy', 97, 4));
    ex.submit(limit('sell', 102, 5));
    ex.submit(limit('sell', 101, 6));
    ex.submit(limit('sell', 101, 7));
    ex.submit(limit('sell', 103, 8));
    const book = ex.book('ZEPH');
    expect(book.symbol).toBe('ZEPH');
    expect(book.bids).toEqual([
      { price: 99, quantity: 5, orders: 2 },
      { price: 98, quantity: 1, orders: 1 },
      { price: 97, quantity: 4, orders: 1 },
    ]);
    expect(book.asks).toEqual([
      { price: 101, quantity: 13, orders: 2 },
      { price: 102, quantity: 5, orders: 1 },
      { price: 103, quantity: 8, orders: 1 },
    ]);
  });

  it('limits to depth levels (default 10)', () => {
    const { ex } = setup();
    for (let i = 0; i < 15; i++) {
      ex.submit(limit('buy', 100 - i, 1));
      ex.submit(limit('sell', 200 + i, 1));
    }
    expect(ex.book('ZEPH').bids).toHaveLength(10);
    expect(ex.book('ZEPH').asks).toHaveLength(10);
    const b3 = ex.book('ZEPH', 3);
    expect(b3.bids.map((l) => l.price)).toEqual([100, 99, 98]);
    expect(b3.asks.map((l) => l.price)).toEqual([200, 201, 202]);
  });
});

describe('Exchange: trades query', () => {
  it('returns trades newest first, with limit and symbol filter', () => {
    const { ex } = setup();
    for (let i = 0; i < 3; i++) {
      ex.submit(limit('sell', 100 + i, 1));
      ex.submit(limit('buy', 100 + i, 1));
    }
    ex.submit(limit('sell', 50, 1, { symbol: 'KORV' }));
    ex.submit(limit('buy', 50, 1, { symbol: 'KORV' }));
    const all = ex.trades();
    expect(all.map((t) => t.id)).toEqual(['t-4', 't-3', 't-2', 't-1']);
    expect(ex.trades({ limit: 2 }).map((t) => t.id)).toEqual(['t-4', 't-3']);
    expect(ex.trades({ symbol: 'ZEPH' }).map((t) => t.id)).toEqual(['t-3', 't-2', 't-1']);
    expect(ex.trades({ symbol: 'ZEPH', limit: 1 }).map((t) => t.price)).toEqual([102]);
    expect(ex.trades({ symbol: 'MILO' })).toEqual([]);
  });

  it('default limit is 50', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 60));
    for (let i = 0; i < 60; i++) ex.submit(limit('buy', 100, 1));
    const t = ex.trades();
    expect(t).toHaveLength(50);
    expect(t[0]!.id).toBe('t-60');
  });

  it('trade log receives every trade in order', () => {
    const { ex, log } = setup();
    ex.submit(limit('sell', 100, 1));
    ex.submit(limit('sell', 101, 1));
    const r = ex.submit(market('buy', 2));
    ex.submit(limit('buy', 90, 1, { symbol: 'MILO' }));
    ex.submit(market('sell', 1, { symbol: 'MILO' }));
    expect(logged(log).map((t) => t.id)).toEqual(['t-1', 't-2', 't-3']);
    expect(logged(log)[0]).toEqual(r.trades[0]);
  });
});

describe('Exchange: returned objects are copies', () => {
  it('mutating a returned order does not change the engine', () => {
    const { ex } = setup();
    const r = ex.submit(limit('buy', 100, 5));
    r.order.remaining = 0;
    r.order.status = 'filled';
    r.order.price = 1;
    expect(ex.getOrder(r.order.id)).toMatchObject({ remaining: 5, status: 'open', price: 100 });
    const g = ex.getOrder(r.order.id)!;
    g.quantity = 999;
    expect(ex.getOrder(r.order.id)?.quantity).toBe(5);
    expect(ex.book('ZEPH').bids).toEqual([{ price: 100, quantity: 5, orders: 1 }]);
    const c = ex.cancel(r.order.id);
    c.status = 'open';
    expect(ex.getOrder(r.order.id)?.status).toBe('cancelled');
  });

  it('mutating returned trades and snapshots does not change the engine', () => {
    const { ex } = setup();
    ex.submit(limit('sell', 100, 2));
    const r = ex.submit(limit('buy', 100, 1));
    r.trades[0]!.price = 1;
    const list = ex.trades();
    expect(list[0]!.price).toBe(100);
    list[0]!.quantity = 77;
    list.pop();
    expect(ex.trades()).toHaveLength(1);
    expect(ex.trades()[0]!.quantity).toBe(1);
    const book = ex.book('ZEPH');
    book.asks[0]!.quantity = 0;
    book.asks.push({ price: 1, quantity: 1, orders: 1 });
    book.bids.push({ price: 1000, quantity: 1, orders: 1 });
    expect(ex.book('ZEPH').asks).toEqual([{ price: 100, quantity: 1, orders: 1 }]);
    expect(ex.book('ZEPH').bids).toEqual([]);
    const syms = ex.symbols();
    syms.push('XXX');
    expect(ex.symbols()).toEqual(['ZEPH', 'KORV', 'MILO']);
  });
});

// MemoryTradeLog keeps Trades in an array. Accessor finds it whichever way the implementation
// exposes it.
function logged(log: MemoryTradeLog) {
  return log.trades;
}
