import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Trade } from '@exchange/shared';
import { Exchange } from '../src/exchange';
import { FileTradeLog, MemoryTradeLog } from '../src/tradelog';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'exchange-tradelog-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function trade(n: number): Trade {
  return {
    id: `t-${n}`,
    seq: n,
    symbol: 'ZEPH',
    price: 100 + n,
    quantity: n,
    buyOrderId: 'o-1',
    sellOrderId: 'o-2',
    buyTraderId: 'alice',
    sellTraderId: 'bob',
    aggressorSide: 'buy',
    timestamp: '2026-01-02T03:04:05.000Z',
  };
}

async function readLines(path: string): Promise<unknown[]> {
  const text = await readFile(path, 'utf8');
  expect(text.endsWith('\n')).toBe(true);
  return text.trimEnd().split('\n').map((l) => JSON.parse(l));
}

describe('FileTradeLog', () => {
  it('writes one JSON line per trade', async () => {
    const path = join(dir, 'trades.jsonl');
    const log = new FileTradeLog(path);
    log.append(trade(1));
    log.append(trade(2));
    log.append(trade(3));
    await log.close();
    expect(await readLines(path)).toEqual([trade(1), trade(2), trade(3)]);
  });

  it('creates missing directories', async () => {
    const path = join(dir, 'a', 'b', 'c', 'trades.jsonl');
    const log = new FileTradeLog(path);
    log.append(trade(1));
    await log.close();
    expect(await readLines(path)).toEqual([trade(1)]);
  });

  it('appends to an existing file', async () => {
    const path = join(dir, 'trades.jsonl');
    const first = new FileTradeLog(path);
    first.append(trade(1));
    await first.close();
    const second = new FileTradeLog(path);
    second.append(trade(2));
    await second.close();
    expect(await readLines(path)).toEqual([trade(1), trade(2)]);
  });

  it('receives every trade from the exchange', async () => {
    const path = join(dir, 'nested', 'trades.jsonl');
    const log = new FileTradeLog(path);
    const ex = new Exchange({ tradeLog: log, now: () => new Date('2026-01-02T03:04:05.000Z') });
    ex.submit({ traderId: 'b', symbol: 'ZEPH', side: 'sell', type: 'limit', price: 100, quantity: 2 });
    ex.submit({ traderId: 'b', symbol: 'ZEPH', side: 'sell', type: 'limit', price: 101, quantity: 2 });
    const r = ex.submit({ traderId: 'a', symbol: 'ZEPH', side: 'buy', type: 'market', quantity: 3 });
    await log.close();
    expect(await readLines(path)).toEqual(r.trades);
  });
});

describe('MemoryTradeLog', () => {
  it('keeps appended trades in order', async () => {
    const log = new MemoryTradeLog();
    log.append(trade(1));
    log.append(trade(2));
    await log.close();
    expect(log.trades).toEqual([trade(1), trade(2)]);
  });
});
