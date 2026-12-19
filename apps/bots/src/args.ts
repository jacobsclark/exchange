import { parseArgs } from 'node:util';

export interface BotOptions {
  url: string;
  bots: number;
  seconds: number;
  seed: number;
}

export const USAGE = `Usage: npm run bots -- [--url http://127.0.0.1:4000] [--bots 10] [--seconds 30] [--seed 1]`;

function intOption(name: string, raw: string, min: number, max: number): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`--${name} must be an integer from ${min} to ${max}, got "${raw}"`);
  }
  return value;
}

/** Return null if --help requested. Otherwise throw if invalid input. */
export function parseOptions(argv: string[]): BotOptions | null {
  const { values } = parseArgs({
    args: argv,
    options: {
      url: { type: 'string', default: 'http://127.0.0.1:4000' },
      bots: { type: 'string', default: '10' },
      seconds: { type: 'string', default: '30' },
      seed: { type: 'string', default: '1' },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  if (values.help) return null;

  const url = values.url.replace(/\/+$/, '');
  try {
    new URL(url);
  } catch {
    throw new Error(`--url is not a valid URL: "${values.url}"`);
  }
  const seconds = Number(values.seconds);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 86_400) {
    throw new Error(`--seconds must be a number above 0 and at most 86400, got "${values.seconds}"`);
  }
  return {
    url,
    bots: intOption('bots', values.bots, 1, 500),
    seconds,
    seed: intOption('seed', values.seed, 0, 2 ** 32 - 1),
  };
}
