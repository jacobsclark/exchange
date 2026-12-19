// Exchange maintains an OrderBook for each stock. Orders matched according to price then time. See
// further rules in docs/CONTRACT.md. All functions operate synchronously so any given order will be
// fully processed before another is started.

import {
  SYMBOLS,
  type BookSnapshot,
  type ErrorCode,
  type NewOrder,
  type Order,
  type Side,
  type SubmitResult,
  type Trade,
} from '@exchange/shared';
import { OrderBook } from './orderbook';
import type { TradeLog } from './tradelog';

export const MAX_QUANTITY = 1_000_000;
export const MAX_PRICE = 100_000_000;
export const MAX_TRADER_ID_LENGTH = 64;
/** Number of most recent trades retained. */
export const TRADE_HISTORY_LIMIT = 10_000;

export class ExchangeError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ExchangeError';
    this.code = code;
  }
}

export interface ExchangeOptions {
  symbols?: readonly string[];
  tradeLog?: TradeLog;
  now?: () => Date;
}

export class Exchange {
  private readonly books = new Map<string, OrderBook>();
  private readonly lastPrices = new Map<string, number | null>();
  /** All orders ever accepted (whether fully matched, cancelled, and so on). */
  private readonly orders = new Map<string, Order>();
  /** Array of recent trades, oldest first. Length will not exceed TRADE_HISTORY_LIMIT. */
  private readonly history: Trade[] = [];
  private readonly tradeLog: TradeLog | undefined;
  private readonly now: () => Date;
  private seq = 0;
  private nextOrderId = 1;
  private nextTradeId = 1;

  constructor(opts: ExchangeOptions = {}) {
    for (const symbol of opts.symbols ?? SYMBOLS) {
      this.books.set(symbol, new OrderBook(symbol));
      this.lastPrices.set(symbol, null);
    }
    this.tradeLog = opts.tradeLog;
    this.now = opts.now ?? (() => new Date());
  }

  symbols(): string[] {
    return [...this.books.keys()];
  }

  /**
   * Validate order, match as far as possible and rest remainder if limit order, or cancel remainder
   * if market order.
   */
  submit(input: NewOrder): SubmitResult {
    validate(input);
    const book = this.bookFor(input.symbol);

    const order: Order = {
      id: `o-${this.nextOrderId++}`,
      traderId: input.traderId,
      symbol: input.symbol,
      side: input.side,
      type: input.type,
      price: input.type === 'limit' ? input.price! : null,
      quantity: input.quantity,
      remaining: input.quantity,
      status: 'open',
      seq: ++this.seq,
      createdAt: this.now().toISOString(),
    };
    this.orders.set(order.id, order);

    const trades = this.match(book, order);

    if (order.remaining === 0) {
      order.status = 'filled';
    } else if (order.type === 'market') {
      // Market orders are never rested.
      order.status = 'cancelled';
    } else {
      order.status = order.remaining < order.quantity ? 'partially_filled' : 'open';
      book.add(order);
    }

    // Only log trades once state of OrderBooks has been updated.
    for (const trade of trades) this.record(trade);

    return { order: { ...order }, trades: trades.map((t) => ({ ...t })) };
  }

  cancel(orderId: string): Order {
    const order = this.orders.get(orderId);
    if (!order) throw new ExchangeError('not_found', `order ${orderId} not found`);
    if (order.status !== 'open' && order.status !== 'partially_filled') {
      throw new ExchangeError('not_cancellable', `order ${orderId} is ${order.status}`);
    }
    this.bookFor(order.symbol).remove(order.id);
    order.status = 'cancelled';
    return { ...order };
  }

  getOrder(orderId: string): Order | undefined {
    const order = this.orders.get(orderId);
    return order ? { ...order } : undefined;
  }

  book(symbol: string, depth = 10): BookSnapshot {
    const book = this.bookFor(symbol);
    return {
      symbol,
      bids: book.levels('buy', depth),
      asks: book.levels('sell', depth),
      lastTradePrice: this.lastPrices.get(symbol) ?? null,
      seq: this.seq,
    };
  }

  /** Recent trades, newest first. Length will not exceed TRADE_HISTORY_LIMIT. */
  trades(opts: { symbol?: string; limit?: number } = {}): Trade[] {
    const { symbol, limit = 50 } = opts;
    if (symbol !== undefined) this.bookFor(symbol); // throws unknown_symbol
    const result: Trade[] = [];
    for (let i = this.history.length - 1; i >= 0 && result.length < limit; i--) {
      const trade = this.history[i]!;
      if (symbol === undefined || trade.symbol === symbol) result.push({ ...trade });
    }
    return result;
  }

  /** Match against orders on opposite side, continuing while prices cross. */
  private match(book: OrderBook, incoming: Order): Trade[] {
    const trades: Trade[] = [];
    const opposite: Side = incoming.side === 'buy' ? 'sell' : 'buy';

    while (incoming.remaining > 0) {
      const resting = book.best(opposite);
      if (!resting || !crosses(incoming, resting.price!)) break;

      const quantity = Math.min(incoming.remaining, resting.remaining);
      incoming.remaining -= quantity;
      resting.remaining -= quantity;
      if (resting.remaining === 0) {
        resting.status = 'filled';
        book.popBest(opposite);
      } else {
        resting.status = 'partially_filled';
      }

      const buy = incoming.side === 'buy' ? incoming : resting;
      const sell = incoming.side === 'buy' ? resting : incoming;
      trades.push({
        id: `t-${this.nextTradeId++}`,
        seq: ++this.seq,
        symbol: incoming.symbol,
        price: resting.price!, // trades happen at the resting order's price
        quantity,
        buyOrderId: buy.id,
        sellOrderId: sell.id,
        buyTraderId: buy.traderId,
        sellTraderId: sell.traderId,
        aggressorSide: incoming.side,
        timestamp: this.now().toISOString(),
      });
    }
    return trades;
  }

  private record(trade: Trade): void {
    this.lastPrices.set(trade.symbol, trade.price);
    this.history.push(trade);
    if (this.history.length > TRADE_HISTORY_LIMIT) this.history.shift();
    this.tradeLog?.append(trade);
  }

  private bookFor(symbol: string): OrderBook {
    const book = this.books.get(symbol);
    if (!book) throw new ExchangeError('unknown_symbol', `unknown symbol ${String(symbol)}`);
    return book;
  }
}

/** Is price of order at restingPrice crossed by incoming order? */
function crosses(incoming: Order, restingPrice: number): boolean {
  if (incoming.type === 'market') return true;
  return incoming.side === 'buy' ? incoming.price! >= restingPrice : incoming.price! <= restingPrice;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** Throw with code validation_error if any details invalid. Check symbol separately. */
function validate(input: NewOrder): void {
  const fail = (message: string): never => {
    throw new ExchangeError('validation_error', message);
  };
  if (typeof input !== 'object' || input === null) fail('order must be an object');
  const { traderId, symbol, side, type, price, quantity } = input;
  if (typeof traderId !== 'string' || traderId.length === 0 || traderId.length > MAX_TRADER_ID_LENGTH) {
    fail(`traderId must be a non-empty string of at most ${MAX_TRADER_ID_LENGTH} characters`);
  }
  if (typeof symbol !== 'string' || symbol.length === 0) fail('symbol must be a non-empty string');
  if (side !== 'buy' && side !== 'sell') fail("side must be 'buy' or 'sell'");
  if (type !== 'limit' && type !== 'market') fail("type must be 'limit' or 'market'");
  if (!isIntInRange(quantity, 1, MAX_QUANTITY)) {
    fail(`quantity must be an integer from 1 to ${MAX_QUANTITY}`);
  }
  if (type === 'limit' && !isIntInRange(price, 1, MAX_PRICE)) {
    fail(`limit orders need an integer price from 1 to ${MAX_PRICE}`);
  }
  // Treat null as equivalent to omitting field from object. Reject any other value.
  if (type === 'market' && price !== undefined && price !== null) {
    fail('market orders must not have a price');
  }
}
