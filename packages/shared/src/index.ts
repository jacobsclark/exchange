// Various types and interfaces used throughout engine, bots and web app code. See docs/CONTRACT.md.
// Prices expressed as whole number of ticks (0.01 units of the made-up currency), quantities as
// whole number of shares.

/** Stocks available to trade. None correspond to actual listed companies. */
export const SYMBOLS = ['ZEPH', 'KORV', 'MILO'] as const;
export type SymbolCode = (typeof SYMBOLS)[number];

export type Side = 'buy' | 'sell';
export type OrderType = 'limit' | 'market';
export type OrderStatus = 'open' | 'partially_filled' | 'filled' | 'cancelled';

export interface NewOrder {
  traderId: string;
  symbol: string;
  side: Side;
  type: OrderType;
  /** Required if placing a limit order. Must be omitted if placing a market order. */
  price?: number;
  quantity: number;
}

export interface Order {
  id: string;
  traderId: string;
  symbol: string;
  side: Side;
  type: OrderType;
  price: number | null;
  quantity: number;
  remaining: number;
  status: OrderStatus;
  /**
   * Sequence number assigned on arrival, from one counter shared across the exchange (gives time
   * priority).
   */
  seq: number;
  createdAt: string;
}

export interface Trade {
  id: string;
  seq: number;
  symbol: string;
  price: number;
  quantity: number;
  buyOrderId: string;
  sellOrderId: string;
  buyTraderId: string;
  sellTraderId: string;
  aggressorSide: Side;
  timestamp: string;
}

export interface SubmitResult {
  order: Order;
  trades: Trade[];
}

export interface BookLevel {
  price: number;
  quantity: number;
  orders: number;
}

export interface BookSnapshot {
  symbol: string;
  /** Descending order of price. */
  bids: BookLevel[];
  /** Ascending order of price. */
  asks: BookLevel[];
  lastTradePrice: number | null;
  /** Sequence number at time snapshot taken. */
  seq: number;
}

export type ErrorCode =
  | 'validation_error'
  | 'unknown_symbol'
  | 'not_found'
  | 'not_cancellable'
  | 'internal_error';

export interface ApiError {
  error: { code: ErrorCode; message: string };
}
