// Start listening. Read values of PORT (default 4000), TRADE_LOG (default ./data/trades.jsonl,
// relative to cwd) and LOG_LEVEL (default info) from environment.

import { resolve } from 'node:path';
import { buildApp } from './app';
import { Exchange } from './exchange';
import { FileTradeLog } from './tradelog';

const HOST = '127.0.0.1';

function readPort(raw: string | undefined): number {
  if (raw === undefined || raw === '') return 4000;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be an integer from 0 to 65535, got "${raw}"`);
  }
  return port;
}

async function main(): Promise<void> {
  const port = readPort(process.env.PORT);
  const tradeLogPath = resolve(process.cwd(), process.env.TRADE_LOG || './data/trades.jsonl');
  const tradeLog = new FileTradeLog(tradeLogPath);
  const exchange = new Exchange({ tradeLog });
  const app = await buildApp({ exchange, logger: { level: process.env.LOG_LEVEL || 'info' } });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      await tradeLog.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port, host: HOST });
  app.log.info({ tradeLog: tradeLogPath }, 'trade log');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
