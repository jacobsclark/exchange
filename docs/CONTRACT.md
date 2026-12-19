# Contract (starter version)

Types common to several areas of code. They live in `packages/shared/src/index.ts`.

## Matching rules

- An order book maintained for each stock in `SYMBOLS`. Prices positive integers, number of ticks; quantities positive integers up to 1,000,000.
- Orders with better price first, then lower `seq` (ie earlier arrival).
- An order will match against orders on the opposite side with crossed prices (ie buy price >= best ask, sell price <= best bid). All trades occur at price(s) of **resting** order(s). `aggressorSide` indicates side of incoming order.
- Any remaining quantity if limit order is rested. Remaining quantity if market order is cancelled. So market orders never rest.
- Self trades currently permitted (prevention is a later milestone).
- Order ids of form `o-<n>`, trade ids of form `t-<n>`, starting from 1. `seq` incremented with each order accepted, and each trade.
- Only `open` and `partially_filled` orders may be cancelled; otherwise `not_cancellable`.

## Engine (`apps/engine/src/`)

- `orderbook.ts`: `class OrderBook` for one symbol (naive: sorted arrays).
- `exchange.ts`:
  - `class ExchangeError extends Error { code: ErrorCode }`
  - `class Exchange` with `constructor(opts?: { symbols?: readonly string[]; tradeLog?: TradeLog; now?: () => Date })`
  - `submit(input: NewOrder): SubmitResult` (validates; throws `ExchangeError` `validation_error` / `unknown_symbol`)
  - `cancel(orderId: string): Order` (throws `not_found` / `not_cancellable`)
  - `getOrder(orderId: string): Order | undefined`
  - `book(symbol: string, depth?: number): BookSnapshot` (default depth 10; throws `unknown_symbol`)
  - `trades(opts?: { symbol?: string; limit?: number }): Trade[]` newest first, default limit 50
  - `symbols(): string[]`
- `tradelog.ts`: `interface TradeLog { append(trade: Trade): void; close(): Promise<void> }`, `class FileTradeLog` (appends one JSON line per trade, creating the directory) and `class MemoryTradeLog` (keeps them in an array, for tests).
- `app.ts`: `buildApp({ exchange, logger? }): Promise<FastifyInstance>` registers the HTTP routes and calls `ready()`.
- `server.ts`: reads `PORT` (default 4000) and `TRADE_LOG` (default `./data/trades.jsonl`), listens on 127.0.0.1, closes cleanly on SIGINT/SIGTERM.

## HTTP API (Fastify, prefix `/api`, JSON)

All errors returned as `{ "error": { "code": ErrorCode, "message": string } }`, with appropriate HTTP status: `validation_error` 400, `unknown_symbol` 404, `not_found` 404, `not_cancellable` 409, `internal_error` 500.

| Method & path | Body / query | 200 response |
|---|---|---|
| `GET /api/health` | | `{ ok: true }` |
| `GET /api/symbols` | | `string[]` |
| `POST /api/orders` | `NewOrder` | `SubmitResult` (201) |
| `GET /api/orders/:id` | | `Order` |
| `DELETE /api/orders/:id` | | `Order` (now `cancelled`) |
| `GET /api/book/:symbol` | `?depth=10` (1 to 100) | `BookSnapshot` |
| `GET /api/trades` | `?symbol=&limit=50` (1 to 500) | `Trade[]` newest first |

## Bots (`apps/bots/src/`)

For example: `npm run bots -- --url http://127.0.0.1:4000 --bots 10 --seconds 30 --seed 1`. Each bot (`traderId` of form `bot-<n>`) places a variety of limit orders close to current mid price for each stock, plus occasional market orders and cancels of some of its outstanding orders. Mid prices all start at 10000 ticks, and drift with trades. Seeded PRNG, so runs repeatable. On completion they output summary of numbers of orders placed, trades, cancels and errors.

## Web (`apps/web`)

Vite runs dev server on port 5180. Proxies requests to `/api` to `http://localhost:4000`, or value of `API_URL` if set. Single page application displaying tabs for each stock, with depth ladder of bids and asks, last price and recent trades, polling once a second.

## Deliberately naive in the starter

Order books as sorted arrays, JSON over HTTP only, no binary protocol, no market data feed, no journal or recovery, no reference model, no auctions or self-trade prevention, nothing benchmarked. See [roadmap](docs/ROADMAP.md).
