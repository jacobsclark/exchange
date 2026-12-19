// Set up Fastify instance with required routes. Don't start listening. That's done in server.ts.

import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { registerErrorHandlers } from './errors';
import type { Exchange } from './exchange';
import { healthRoutes } from './routes/health';
import { marketRoutes } from './routes/market';
import { orderRoutes } from './routes/orders';

export interface BuildAppOptions {
  exchange: Exchange;
  /** Pass through to Fastify. Default is false, ie no logging. Suitable for running tests. */
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({ exchange, logger = false }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger, bodyLimit: 64 * 1024 });
  registerErrorHandlers(app);
  healthRoutes(app, exchange);
  orderRoutes(app, exchange);
  marketRoutes(app, exchange);
  await app.ready();
  return app;
}
