import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BookSnapshot, NewOrder, Order, SubmitResult, Trade } from '@exchange/shared';
import { buildApp } from '../src/app';
import { Exchange } from '../src/exchange';
import { MemoryTradeLog } from '../src/tradelog';

let app: FastifyInstance;
let log: MemoryTradeLog;

beforeEach(async () => {
  log = new MemoryTradeLog();
  app = await buildApp({ exchange: new Exchange({ tradeLog: log, now: () => new Date('2026-01-02T03:04:05.000Z') }) });
});

afterEach(async () => {
  await app.close();
});

function order(o: Partial<NewOrder> = {}): NewOrder {
  return { traderId: 'alice', symbol: 'ZEPH', side: 'buy', type: 'limit', price: 100, quantity: 1, ...o };
}

async function post(body: unknown): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'POST', url: '/api/orders', payload: body as object });
}

function expectError(res: LightMyRequestResponse, status: number, code: string) {
  expect(res.statusCode, res.body).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  const body = res.json();
  expect(Object.keys(body)).toEqual(['error']);
  expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe('string');
  expect(body.error.message.length).toBeGreaterThan(0);
}

describe('GET /api/health and /api/symbols', () => {
  it('health returns ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('symbols returns the list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/symbols' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(['ZEPH', 'KORV', 'MILO']);
  });
});

describe('POST /api/orders', () => {
  it('returns 201 with a SubmitResult for a resting order', async () => {
    const res = await post(order());
    expect(res.statusCode).toBe(201);
    const body = res.json() as SubmitResult;
    expect(body.trades).toEqual([]);
    expect(body.order).toMatchObject({ id: 'o-1', status: 'open', remaining: 1, price: 100, seq: 1 });
  });

  it('returns trades when crossing', async () => {
    await post(order({ side: 'sell', traderId: 'bob', quantity: 3 }));
    const res = await post(order({ quantity: 2, price: 105 }));
    expect(res.statusCode).toBe(201);
    const body = res.json() as SubmitResult;
    expect(body.order.status).toBe('filled');
    expect(body.trades).toHaveLength(1);
    expect(body.trades[0]).toMatchObject({ id: 't-1', price: 100, quantity: 2, aggressorSide: 'buy' });
    expect(log.trades).toHaveLength(1);
  });

  it('accepts a market order without price (201, cancelled into empty book)', async () => {
    const { price: _p, ...rest } = order({ type: 'market' });
    const res = await post(rest);
    expect(res.statusCode).toBe(201);
    expect((res.json() as SubmitResult).order).toMatchObject({ type: 'market', price: null, status: 'cancelled' });
  });

  const bad: [string, unknown][] = [
    ['quantity 0', order({ quantity: 0 })],
    ['non-integer quantity', order({ quantity: 1.5 })],
    ['too large quantity', order({ quantity: 1_000_001 })],
    ['missing price on limit', { traderId: 'a', symbol: 'ZEPH', side: 'buy', type: 'limit', quantity: 1 }],
    ['non-integer price', order({ price: 10.5 })],
    ['price on market', order({ type: 'market', price: 100 })],
    ['empty traderId', order({ traderId: '' })],
    ['bad side', { ...order(), side: 'up' }],
    ['missing quantity', { traderId: 'a', symbol: 'ZEPH', side: 'buy', type: 'limit', price: 1 }],
    ['string quantity', { ...order(), quantity: '1' }],
  ];
  for (const [name, body] of bad) {
    it(`400 validation_error for ${name}`, async () => {
      expectError(await post(body), 400, 'validation_error');
    });
  }

  it('400 validation_error for malformed JSON', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { 'content-type': 'application/json' },
      payload: '{"traderId": ',
    });
    expectError(res, 400, 'validation_error');
  });

  it('400 validation_error for missing body', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/orders' });
    expectError(res, 400, 'validation_error');
  });

  it('404 unknown_symbol', async () => {
    expectError(await post(order({ symbol: 'NOPE' })), 404, 'unknown_symbol');
  });
});

describe('GET /api/orders/:id and DELETE /api/orders/:id', () => {
  it('gets an order', async () => {
    await post(order());
    const res = await app.inject({ method: 'GET', url: '/api/orders/o-1' });
    expect(res.statusCode).toBe(200);
    expect(res.json() as Order).toMatchObject({ id: 'o-1', status: 'open' });
  });

  it('404 not_found for unknown order', async () => {
    expectError(await app.inject({ method: 'GET', url: '/api/orders/o-42' }), 404, 'not_found');
    expectError(await app.inject({ method: 'DELETE', url: '/api/orders/o-42' }), 404, 'not_found');
  });

  it('cancels an open order and returns it', async () => {
    await post(order());
    const res = await app.inject({ method: 'DELETE', url: '/api/orders/o-1' });
    expect(res.statusCode).toBe(200);
    expect(res.json() as Order).toMatchObject({ id: 'o-1', status: 'cancelled' });
    const again = await app.inject({ method: 'DELETE', url: '/api/orders/o-1' });
    expectError(again, 409, 'not_cancellable');
  });

  it('409 not_cancellable for a filled order', async () => {
    await post(order({ side: 'sell' }));
    await post(order());
    expectError(await app.inject({ method: 'DELETE', url: '/api/orders/o-1' }), 409, 'not_cancellable');
  });
});

describe('GET /api/book/:symbol', () => {
  it('returns a snapshot with default depth 10', async () => {
    for (let i = 0; i < 12; i++) await post(order({ price: 100 - i }));
    const res = await app.inject({ method: 'GET', url: '/api/book/ZEPH' });
    expect(res.statusCode).toBe(200);
    const book = res.json() as BookSnapshot;
    expect(book.symbol).toBe('ZEPH');
    expect(book.bids).toHaveLength(10);
    expect(book.bids[0]).toEqual({ price: 100, quantity: 1, orders: 1 });
    expect(book.asks).toEqual([]);
    expect(book.lastTradePrice).toBeNull();
    expect(book.seq).toBe(12);
  });

  it('honours depth', async () => {
    for (let i = 0; i < 5; i++) await post(order({ price: 100 - i }));
    const res = await app.inject({ method: 'GET', url: '/api/book/ZEPH?depth=2' });
    expect(res.statusCode).toBe(200);
    expect((res.json() as BookSnapshot).bids.map((l) => l.price)).toEqual([100, 99]);
    const r1 = await app.inject({ method: 'GET', url: '/api/book/ZEPH?depth=1' });
    expect(r1.statusCode).toBe(200);
    const r100 = await app.inject({ method: 'GET', url: '/api/book/ZEPH?depth=100' });
    expect(r100.statusCode).toBe(200);
  });

  for (const depth of ['0', '101', '-1', 'abc', '1.5']) {
    it(`400 for depth=${depth}`, async () => {
      expectError(await app.inject({ method: 'GET', url: `/api/book/ZEPH?depth=${depth}` }), 400, 'validation_error');
    });
  }

  it('404 unknown_symbol', async () => {
    expectError(await app.inject({ method: 'GET', url: '/api/book/NOPE' }), 404, 'unknown_symbol');
  });
});

describe('GET /api/trades', () => {
  async function seedTrades() {
    for (let i = 0; i < 3; i++) {
      await post(order({ side: 'sell', price: 100 + i }));
      await post(order({ price: 100 + i }));
    }
    await post(order({ symbol: 'KORV', side: 'sell' }));
    await post(order({ symbol: 'KORV' }));
  }

  it('returns trades newest first', async () => {
    await seedTrades();
    const res = await app.inject({ method: 'GET', url: '/api/trades' });
    expect(res.statusCode).toBe(200);
    expect((res.json() as Trade[]).map((t) => t.id)).toEqual(['t-4', 't-3', 't-2', 't-1']);
  });

  it('filters by symbol and limit', async () => {
    await seedTrades();
    const res = await app.inject({ method: 'GET', url: '/api/trades?symbol=ZEPH&limit=2' });
    expect(res.statusCode).toBe(200);
    expect((res.json() as Trade[]).map((t) => t.id)).toEqual(['t-3', 't-2']);
    const r500 = await app.inject({ method: 'GET', url: '/api/trades?limit=500' });
    expect(r500.statusCode).toBe(200);
    const r1 = await app.inject({ method: 'GET', url: '/api/trades?limit=1' });
    expect(r1.json()).toHaveLength(1);
  });

  it('empty array when no trades', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/trades' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  for (const limit of ['0', '501', 'abc', '-3']) {
    it(`400 for limit=${limit}`, async () => {
      expectError(await app.inject({ method: 'GET', url: `/api/trades?limit=${limit}` }), 400, 'validation_error');
    });
  }

  it('404 unknown_symbol for unknown symbol filter', async () => {
    expectError(await app.inject({ method: 'GET', url: '/api/trades?symbol=NOPE' }), 404, 'unknown_symbol');
  });
});

describe('unknown routes', () => {
  it('use the error shape', async () => {
    expectError(await app.inject({ method: 'GET', url: '/api/nope' }), 404, 'not_found');
  });
});
