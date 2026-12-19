// Place a variety of limit orders close to current mid price, plus occasional market orders, and
// cancel some outstanding orders.

import type { NewOrder, Side, Trade } from '@exchange/shared';
import { ApiRequestError, type ExchangeClient } from './client';
import { pick, randInt, type Rng } from './prng';

export const START_MID = 10_000;

/** Current mid price for each stock, shared between all traders and adjusted as trades occur. */
export class Market {
  private readonly mids = new Map<string, number>();

  constructor(readonly symbols: readonly string[]) {
    for (const s of symbols) this.mids.set(s, START_MID);
  }

  mid(symbol: string): number {
    return this.mids.get(symbol) ?? START_MID;
  }

  /** Move mid price most of way towards price of each trade. */
  onTrades(trades: readonly Trade[]): void {
    for (const t of trades) {
      const mid = this.mid(t.symbol);
      this.mids.set(t.symbol, Math.max(1, Math.round(mid * 0.3 + t.price * 0.7)));
    }
  }
}

export interface Stats {
  orders: number;
  marketOrders: number;
  trades: number;
  volume: number;
  cancels: number;
  /** Ignore error from exchange indicating order already fully matched. */
  cancelsTooLate: number;
  errors: number;
}

export function emptyStats(): Stats {
  return { orders: 0, marketOrders: 0, trades: 0, volume: 0, cancels: 0, cancelsTooLate: 0, errors: 0 };
}

const MARKET_ORDER_CHANCE = 0.1;
const CANCEL_CHANCE = 0.2;
const MAX_TRACKED_OPEN = 50;

export class Bot {
  readonly traderId: string;
  readonly stats = emptyStats();
  private readonly open: string[] = [];
  lastError: string | undefined;

  constructor(
    index: number,
    private readonly rng: Rng,
    private readonly client: ExchangeClient,
    private readonly market: Market,
  ) {
    this.traderId = `bot-${index}`;
  }

  async run(shouldStop: () => boolean): Promise<void> {
    while (!shouldStop()) {
      await this.step();
      if (shouldStop()) break;
      await sleep(randInt(this.rng, 10, 60));
    }
  }

  async step(): Promise<void> {
    const roll = this.rng();
    if (this.open.length > 0 && roll < CANCEL_CHANCE) {
      await this.cancelOne();
    } else if (roll < CANCEL_CHANCE + MARKET_ORDER_CHANCE) {
      await this.submit(this.marketOrder());
    } else {
      await this.submit(this.limitOrder());
    }
  }

  private limitOrder(): NewOrder {
    const symbol = pick(this.rng, this.market.symbols);
    const side: Side = this.rng() < 0.5 ? 'buy' : 'sell';
    const mid = this.market.mid(symbol);
    // Place most orders away from current mid price, but occasionally cross by a few ticks.
    const offset = randInt(this.rng, -4, 20);
    const price = Math.max(1, side === 'buy' ? mid - offset : mid + offset);
    return { traderId: this.traderId, symbol, side, type: 'limit', price, quantity: randInt(this.rng, 1, 100) };
  }

  private marketOrder(): NewOrder {
    const symbol = pick(this.rng, this.market.symbols);
    const side: Side = this.rng() < 0.5 ? 'buy' : 'sell';
    return { traderId: this.traderId, symbol, side, type: 'market', quantity: randInt(this.rng, 1, 50) };
  }

  private async submit(order: NewOrder): Promise<void> {
    try {
      const result = await this.client.submit(order);
      this.stats.orders++;
      if (order.type === 'market') this.stats.marketOrders++;
      this.stats.trades += result.trades.length;
      for (const t of result.trades) this.stats.volume += t.quantity;
      this.market.onTrades(result.trades);
      const status = result.order.status;
      if (status === 'open' || status === 'partially_filled') {
        this.open.push(result.order.id);
        if (this.open.length > MAX_TRACKED_OPEN) this.open.shift();
      }
    } catch (err) {
      this.fail(err);
    }
  }

  private async cancelOne(): Promise<void> {
    const i = Math.floor(this.rng() * this.open.length);
    const [orderId] = this.open.splice(i, 1);
    if (orderId === undefined) return;
    try {
      await this.client.cancel(orderId);
      this.stats.cancels++;
    } catch (err) {
      // Another trader may have matched against our order.
      if (err instanceof ApiRequestError && err.code === 'not_cancellable') this.stats.cancelsTooLate++;
      else this.fail(err);
    }
  }

  private fail(err: unknown): void {
    this.stats.errors++;
    this.lastError = err instanceof Error ? err.message : String(err);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
