import type { NewOrder, Order, SubmitResult } from '@exchange/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ExchangeError, MAX_PRICE, MAX_QUANTITY, MAX_TRADER_ID_LENGTH, type Exchange } from '../exchange';
import { parse } from './validate';

export const newOrderSchema = z
  .object({
    traderId: z.string().min(1).max(MAX_TRADER_ID_LENGTH),
    symbol: z.string().min(1),
    side: z.enum(['buy', 'sell']),
    type: z.enum(['limit', 'market']),
    // Treat null as equivalent to omitting field, as done in engine.
    price: z.number().int().positive().max(MAX_PRICE).nullish(),
    quantity: z.number().int().positive().max(MAX_QUANTITY),
  })
  .superRefine((order, ctx) => {
    if (order.type === 'limit' && order.price == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['price'], message: 'limit orders need a price' });
    }
    if (order.type === 'market' && order.price != null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['price'], message: 'market orders must not have a price' });
    }
  });

const orderParamsSchema = z.object({ id: z.string().min(1).max(64) });

export function orderRoutes(app: FastifyInstance, exchange: Exchange): void {
  app.post('/api/orders', async (request, reply): Promise<SubmitResult> => {
    const body = parse(newOrderSchema, request.body, 'body');
    const { price, ...rest } = body;
    const input: NewOrder = price == null ? rest : { ...rest, price };
    const result = exchange.submit(input);
    reply.status(201);
    return result;
  });

  app.get('/api/orders/:id', async (request): Promise<Order> => {
    const { id } = parse(orderParamsSchema, request.params, 'params');
    const order = exchange.getOrder(id);
    if (!order) throw new ExchangeError('not_found', `order ${id} not found`);
    return order;
  });

  app.delete('/api/orders/:id', async (request): Promise<Order> => {
    const { id } = parse(orderParamsSchema, request.params, 'params');
    return exchange.cancel(id);
  });
}
