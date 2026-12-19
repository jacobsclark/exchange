// See docs/CONTRACT.md, section "Bots". For example: npm run bots -- --url http://127.0.0.1:4000
// --bots 10 --seconds 30 --seed 1

import { parseOptions, USAGE, type BotOptions } from './args';
import { Bot, emptyStats, Market, type Stats } from './bot';
import { ExchangeClient } from './client';
import { deriveSeed, mulberry32 } from './prng';

function summarize(bots: readonly Bot[], startedAt: number, interrupted: boolean): string {
  const total: Stats = emptyStats();
  for (const bot of bots) {
    for (const key of Object.keys(total) as (keyof Stats)[]) total[key] += bot.stats[key];
  }
  const seconds = (Date.now() - startedAt) / 1000;
  const lines = [
    `bots summary${interrupted ? ' (interrupted)' : ''}: ${bots.length} bots, ${seconds.toFixed(1)}s`,
    `  orders:  ${total.orders} (${total.marketOrders} market), ${(total.orders / Math.max(seconds, 0.001)).toFixed(1)}/s`,
    `  trades:  ${total.trades} (volume ${total.volume})`,
    `  cancels: ${total.cancels} (${total.cancelsTooLate} too late, already filled)`,
    `  errors:  ${total.errors}`,
  ];
  const lastError = bots.map((b) => b.lastError).find((e) => e !== undefined);
  if (lastError) lines.push(`  last error: ${lastError}`);
  return lines.join('\n');
}

async function main(): Promise<number> {
  let options: BotOptions | null;
  try {
    options = parseOptions(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    console.error(USAGE);
    return 2;
  }
  if (!options) {
    console.log(USAGE);
    return 0;
  }

  const client = new ExchangeClient(options.url);
  let symbols: string[];
  try {
    await client.health();
    symbols = await client.symbols();
  } catch (err) {
    console.error(`cannot reach the exchange at ${options.url}: ${err instanceof Error ? err.message : err}`);
    return 1;
  }
  if (symbols.length === 0) {
    console.error('the exchange lists no symbols');
    return 1;
  }

  const market = new Market(symbols);
  const bots = Array.from(
    { length: options.bots },
    (_, i) => new Bot(i + 1, mulberry32(deriveSeed(options.seed, i)), client, market),
  );

  const startedAt = Date.now();
  const deadline = startedAt + options.seconds * 1000;
  let interrupted = false;
  const shouldStop = () => interrupted || Date.now() >= deadline;

  process.on('SIGINT', () => {
    if (interrupted) {
      // On second Ctrl-C don't wait for outstanding requests to complete.
      console.log(summarize(bots, startedAt, true));
      process.exit(0);
    }
    interrupted = true;
  });

  console.log(
    `running ${options.bots} bots against ${options.url} for ${options.seconds}s (seed ${options.seed}, symbols ${symbols.join(', ')})`,
  );
  await Promise.all(bots.map((bot) => bot.run(shouldStop)));
  console.log(summarize(bots, startedAt, interrupted));
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
