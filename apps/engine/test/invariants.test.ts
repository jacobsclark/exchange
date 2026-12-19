import { describe, expect, it } from 'vitest';
import type { NewOrder, Order, Trade } from '@exchange/shared';
import { Exchange, ExchangeError } from '../src/exchange';
import { MemoryTradeLog } from '../src/tradelog';

// PRNG seeded with specified value.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEPS = 3000;
const SEEDS = [1, 2, 3];

/** Simple assertion function. Thousands of calls to expect() too slow. */
function check(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`invariant violated: ${msg}`);
}

describe('Exchange invariants under random orders', () => {
  for (const seed of SEEDS) {
    it(`holds invariants after every step (seed ${seed})`, () => {
      const rand = mulberry32(seed);
      const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
      const ex = new Exchange({ tradeLog: new MemoryTradeLog(), now: () => new Date(0) });
      const symbols = ex.symbols();
      const orderIds: string[] = [];
      const filledByOrder = new Map<string, number>();
      const allTrades: Trade[] = [];
      let lastSeq = 0;

      for (let step = 0; step < STEPS; step++) {
        const r = rand();
        if (r < 0.15 && orderIds.length > 0) {
          const id = orderIds[int(0, orderIds.length - 1)]!;
          const before = ex.getOrder(id)!;
          try {
            const c = ex.cancel(id);
            check(c.status === 'cancelled', `cancel ${id} returned ${c.status}`);
            check(before.status === 'open' || before.status === 'partially_filled', `cancelled ${id} in status ${before.status}`);
          } catch (e) {
            check(e instanceof ExchangeError && e.code === 'not_cancellable', `cancel ${id}: unexpected error ${String(e)}`);
            check(before.status === 'filled' || before.status === 'cancelled', `cancel of ${id} (${before.status}) refused`);
          }
        } else {
          const symbol = symbols[int(0, symbols.length - 1)]!;
          const side = rand() < 0.5 ? 'buy' : 'sell';
          const isMarket = rand() < 0.1;
          const input: NewOrder = {
            traderId: `t${int(1, 5)}`,
            symbol,
            side,
            type: isMarket ? 'market' : 'limit',
            quantity: int(1, 50),
            ...(isMarket ? {} : { price: int(95, 105) }),
          };
          const res = ex.submit(input);
          orderIds.push(res.order.id);
          check(res.order.seq > lastSeq, `order seq not increasing at step ${step}`);
          lastSeq = res.order.seq;
          let filled = 0;
          for (const t of res.trades) {
            check(t.seq > lastSeq, `trade seq not increasing at step ${step}`);
            lastSeq = t.seq;
            check(t.quantity > 0 && t.symbol === symbol && t.aggressorSide === side, `bad trade ${JSON.stringify(t)}`);
            if (!isMarket) {
              check(side === 'buy' ? t.price <= input.price! : t.price >= input.price!, `trade through limit ${JSON.stringify(t)}`);
            }
            filled += t.quantity;
            filledByOrder.set(t.buyOrderId, (filledByOrder.get(t.buyOrderId) ?? 0) + t.quantity);
            filledByOrder.set(t.sellOrderId, (filledByOrder.get(t.sellOrderId) ?? 0) + t.quantity);
            allTrades.push(t);
          }
          check(res.order.remaining === input.quantity - filled, `remaining of ${res.order.id} at step ${step}`);
          // All Orders involved in this step of matching. Total filled for each should equal
          // quantity - remaining, ie never overfilled.
          for (const t of res.trades) {
            for (const id of [t.buyOrderId, t.sellOrderId]) {
              const o = ex.getOrder(id)!;
              check(o.quantity - o.remaining === filledByOrder.get(id) && o.remaining >= 0, `fills of ${id} at step ${step}`);
            }
          }
          if (isMarket) check(res.order.status === 'filled' || res.order.status === 'cancelled', `market order rested at step ${step}`);
        }

        // Check various invariants hold for OrderBooks for all stocks.
        for (const s of symbols) {
          const book = ex.book(s, 100);
          for (const lvl of [...book.bids, ...book.asks]) {
            check(lvl.quantity > 0 && lvl.orders > 0, `empty level ${s} ${lvl.price} at step ${step}`);
          }
          for (let i = 1; i < book.bids.length; i++) check(book.bids[i]!.price < book.bids[i - 1]!.price, `bids out of order ${s} at step ${step}`);
          for (let i = 1; i < book.asks.length; i++) check(book.asks[i]!.price > book.asks[i - 1]!.price, `asks out of order ${s} at step ${step}`);
          if (book.bids.length > 0 && book.asks.length > 0) {
            check(book.bids[0]!.price < book.asks[0]!.price, `crossed book ${s} at step ${step}`);
          }
        }
      }

      // Check total fills for each Order equals sum of fills on each Trade. Cheap to do, given size
      // of data set.
      const resting = new Map<string, number>();
      for (const id of orderIds) {
        const o = ex.getOrder(id) as Order;
        check(o !== undefined, `order ${id} missing`);
        const f = filledByOrder.get(id) ?? 0;
        check(f <= o.quantity, `order ${id} overfilled`);
        check(o.remaining >= 0 && o.quantity - o.remaining === f, `fills of ${id}`);
        if (o.status === 'filled') check(o.remaining === 0, `filled ${id} has remaining`);
        if (o.status === 'open') check(o.remaining === o.quantity, `open ${id} has fills`);
        if (o.status === 'partially_filled') check(o.remaining > 0 && o.remaining < o.quantity, `partial ${id}`);
        if (o.type === 'market') check(o.status === 'filled' || o.status === 'cancelled', `market ${id} resting`);
        if (o.status === 'open' || o.status === 'partially_filled') {
          const key = `${o.symbol}:${o.side}:${o.price}`;
          resting.set(key, (resting.get(key) ?? 0) + o.remaining);
        }
      }
      // Sum of remaining quantities of resting Orders at each price level equals Book level.
      const fromBook = new Map<string, number>();
      for (const s of symbols) {
        const book = ex.book(s, 100);
        for (const l of book.bids) fromBook.set(`${s}:buy:${l.price}`, l.quantity);
        for (const l of book.asks) fromBook.set(`${s}:sell:${l.price}`, l.quantity);
      }
      expect(fromBook).toEqual(resting);
      expect(allTrades.length).toBeGreaterThan(100);
    });
  }
});
