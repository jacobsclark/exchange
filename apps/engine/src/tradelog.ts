// Where details of matched trades are logged. Currently just writes one line of JSON per trade to
// file. Proper journaling to allow recovery on restart, later.

import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Trade } from '@exchange/shared';

export interface TradeLog {
  append(trade: Trade): void;
  close(): Promise<void>;
}

/** Write one line of JSON representing the Trade to specified file. Done synchronously. */
export class FileTradeLog implements TradeLog {
  readonly path: string;
  private closed = false;

  constructor(path: string) {
    this.path = path;
    mkdirSync(dirname(path), { recursive: true });
  }

  append(trade: Trade): void {
    if (this.closed) throw new Error(`trade log ${this.path} is closed`);
    appendFileSync(this.path, JSON.stringify(trade) + '\n', 'utf8');
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

/** Store Trades in memory. Useful when testing. */
export class MemoryTradeLog implements TradeLog {
  readonly trades: Trade[] = [];
  closed = false;

  append(trade: Trade): void {
    this.trades.push({ ...trade });
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}
