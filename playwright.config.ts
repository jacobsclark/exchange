import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Allow ports used by processes to be overridden. For example to avoid clash with processes running
// under default ports.
const PORT = Number(process.env.PORT ?? 4000);
const WEB_PORT = Number(process.env.WEB_PORT ?? 5180);
const API_URL = `http://127.0.0.1:${PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
// Write trades generated during e2e tests to a separate directory.
const TRADE_LOG = process.env.E2E_TRADE_LOG ?? join(tmpdir(), 'exchange-e2e', `trades-${PORT}.jsonl`);

export default defineConfig({
  testDir: './e2e',
  // Share single instance of Exchange between all tests. Therefore run them sequentially.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: { baseURL: WEB_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run start -w apps/engine',
      url: `${API_URL}/api/health`,
      env: { PORT: String(PORT), TRADE_LOG, LOG_LEVEL: 'warn' },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npm run dev -w apps/web -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      env: { API_URL },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
