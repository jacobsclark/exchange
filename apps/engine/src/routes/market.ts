import type { BookSnapshot, Trade } from '@exchange/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Exchange } from '../exchange';
import { parse } from './validate';

const bookParamsSchema = z.object({ symbol: z.string().min(1).max(64) });
const bookQuerySchema = z.object({ depth: z.coerce.number().int().min(1).max(100).default(10) });

const tradesQuerySchema = z.object({
  symbol: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

export function marketRoutes(app: FastifyInstance, exchange: Exchange): void {
  app.get('/api/book/:symbol', async (request): Promise<BookSnapshot> => {
    const { symbol } = parse(bookParamsSchema, request.params, 'params');
    const { depth } = parse(bookQuerySchema, request.query, 'query');
    return exchange.book(symbol, depth);
  });

  app.get('/api/trades', async (request): Promise<Trade[]> => {
    const { symbol, limit } = parse(tradesQuerySchema, request.query, 'query');
    return exchange.trades({ symbol, limit });
  });
}
