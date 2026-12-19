# Exchange

A number of automated traders send orders to buy and sell a small number of made-up stocks (`ZEPH`, `KORV` and `MILO`), which are matched by price and then time. The best prices available to buy and sell each stock are displayed, together with recent trades, in a web page. All traders act according to fairly simple fixed rules. There is no interface to any real markets or prices, and no actual accounts, money, and so on involved.

As currently implemented, limit, market and cancel orders can all be successfully processed end-to-end via a JSON HTTP API, and trades logged. A number of random traders will happily trade with each other. Many features and improvements are missing; see "Current limitations" below, and also the [roadmap](docs/ROADMAP.md).

## Layout

```
apps/
  engine/             Matching engine and Fastify HTTP API (Node 22, TypeScript)
    src/orderbook.ts  One order book per symbol (sorted arrays)
    src/exchange.ts   Validation, matching, cancels, trade ids and sequence numbers
    src/tradelog.ts   Trade log (one JSON line per trade)
    src/app.ts        Builds the Fastify app and registers the /api routes
    src/server.ts     Starts the HTTP server
  bots/               Simulated traders that send orders over HTTP
  web/                React + Vite page: depth ladder, last price, recent trades
packages/
  shared/             Types shared by engine, bots and web (the contract)
e2e/                  Playwright end-to-end tests
docs/
  CONTRACT.md         Matching rules, engine interface, HTTP endpoints
  ROADMAP.md          Planned milestones
```

## Requirements

- Node 22 with npm
- For end-to-end tests: Playwright (`npx playwright install chromium`) to drive the browser.

No DB, Docker or Internet connection required once npm packages installed.

## Setup

```bash
npm install
cp .env.example .env    # optional; local settings only, no secrets
```

`PORT` (default 4000) and `TRADE_LOG` (default `./data/trades.jsonl`) are read from `.env`, if present. These defaults work if there is no `.env` file.

## Running

In separate terminals:

```bash
npm run dev:engine                      # engine and API on http://127.0.0.1:4000 (health check: /api/health)
npm run dev:web                         # page on http://localhost:5180, proxies /api to port 4000
npm run bots -- --bots 10 --seconds 30  # 10 bots trading for 30 seconds
```

Open http://localhost:5180, select a stock, and watch its order book and trades update as traders place orders. Traders accept `--url` (default `http://127.0.0.1:4000`) and `--seed` arguments. The same seed gives each trader the same random choices, although timing means two runs are not identical. On completion they output counts of various events.

## Tests

```bash
npm test           # engine unit and API tests (Vitest)
npm run typecheck  # TypeScript across all workspaces
npm run test:e2e   # Playwright end-to-end tests
```

## Matching rules

See [docs/CONTRACT.md](docs/CONTRACT.md) for full details. Briefly:

- An order book is maintained for each stock. Prices are positive whole numbers of ticks (1 tick = 0.01 of the made-up currency), quantities positive integers up to 1,000,000.
- Orders with better price take precedence, otherwise earlier arrival.
- An order will match against any orders on the opposite side with crossed prices. All trades occur at the price of the resting order(s).
- Any unmatched portion of a limit order is rested. Any unmatched portion of a market order is cancelled. Market orders therefore never rest.
- Only `open` or `partially_filled` orders may be cancelled.
- Currently self-trades permitted.

## Current limitations

A number of simplifications and omissions have been made:

- **Naive order book.** Order books implemented as sorted arrays, so O(n) to insert and delete.
- **JSON over HTTP only.** All communication via HTTP with JSON bodies. No binary protocol, no long-lived connections.
- **No market data feed.** No facility to broadcast changes to order books, and so on, to interested parties. Clients must poll the HTTP API.
- **No journal or recovery.** All state held in memory. No means of saving state to allow recovery on restart.
- **Trade log is write-only.** Trades logged, but no facility to read them back.
- **No reference model.** No 'reference' implementation to check results against; tests cover hand-written cases only.
- **Limited order types.** Only limit, market and cancel orders implemented. No cancel-replace, opening and closing auctions, prevention of self-trading, and so on.
- **Nothing benchmarked.** No measurement of rate of orders processed, latencies, and so on.
- **Simple bots.** Very basic set of algorithms implemented by traders.

## License

MIT. See [LICENSE](LICENSE).
