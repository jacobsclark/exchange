import type { FastifyInstance } from 'fastify';
import type { Exchange } from '../exchange';

export function healthRoutes(app: FastifyInstance, exchange: Exchange): void {
  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/symbols', async () => exchange.symbols());
}
