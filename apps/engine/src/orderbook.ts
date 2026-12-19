// OrderBook holds 2 arrays of orders, one for bids, one for asks, each sorted with best price at
// index 0 (bids descending, asks ascending), then by seq. O(n) to insert or delete. Faster
// structures to be implemented later.

import type { BookLevel, Order, Side } from '@exchange/shared';

export class OrderBook {
  readonly symbol: string;
  private readonly bids: Order[] = [];
  private readonly asks: Order[] = [];

  constructor(symbol: string) {
    this.symbol = symbol;
  }

  /** Add order to appropriate array. The Order object passed in is retained. */
  add(order: Order): void {
    if (order.price === null) throw new Error('only limit orders can rest in the book');
    const list = this.side(order.side);
    // Insert after each order which should take precedence over the one being added.
    let i = 0;
    while (i < list.length && hasPriority(list[i]!, order)) i++;
    list.splice(i, 0, order);
  }

  /** Find order by id and delete from array. Return the Order, or undefined. */
  remove(orderId: string): Order | undefined {
    for (const list of [this.bids, this.asks]) {
      const i = list.findIndex((o) => o.id === orderId);
      if (i !== -1) return list.splice(i, 1)[0];
    }
    return undefined;
  }

  /** Return best order on specified side, or undefined. */
  best(side: Side): Order | undefined {
    return this.side(side)[0];
  }

  /**
   * Return best order on specified side and delete it from array (used when order is fully
   * matched).
   */
  popBest(side: Side): Order | undefined {
    return this.side(side).shift();
  }

  /** Array of all orders on specified side, in priority order. Read only. */
  orders(side: Side): readonly Order[] {
    return this.side(side);
  }

  /** Array of price levels, best first, up to specified depth. */
  levels(side: Side, depth: number): BookLevel[] {
    const levels: BookLevel[] = [];
    for (const order of this.side(side)) {
      const last = levels[levels.length - 1];
      if (last && last.price === order.price) {
        last.quantity += order.remaining;
        last.orders += 1;
      } else {
        if (levels.length >= depth) break;
        levels.push({ price: order.price!, quantity: order.remaining, orders: 1 });
      }
    }
    return levels;
  }

  private side(side: Side): Order[] {
    return side === 'buy' ? this.bids : this.asks;
  }
}

/** True if order a has higher priority than order b. */
function hasPriority(a: Order, b: Order): boolean {
  const ap = a.price!;
  const bp = b.price!;
  if (ap !== bp) return a.side === 'buy' ? ap > bp : ap < bp;
  return a.seq < b.seq;
}
