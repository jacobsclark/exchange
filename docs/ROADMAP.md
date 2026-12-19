# Roadmap

As currently implemented, limit and market orders and cancels can be received via HTTP, matched as appropriate and details of trades logged. Order books displayed in web page. See README under "Current limitations". The following are milestones to implement the remaining functionality to produce a fast, recoverable exchange, giving identical results to a reference implementation. Each would be completed in full, with a clear test of when it is done, before proceeding to the next.

All stocks, orders, traders and so on fictitious. No connection to any external system or source of market information.

## Overall success criteria

On a single machine, no external connections:

1. **Exact matching.** Results of matching 10m orders over about 20 stocks identical, trade for trade, to reference implementation.
2. **Speed.** At least 500,000 orders per second, on one core, with p99 time to complete matching less than 50us.
3. **Reliable market data.** Traders able to correctly reconstruct order books with up to 5% messages lost.
4. **Crash recovery.** Kill and restart exchange process at various points, with no lost or duplicate trades.
5. **Scale.** 2000 traders trading successfully through the binary protocol for 30 minutes, with all checks OK.
6. **Replay.** Web page able to display correct order books and trades for any minute of the day.

## Milestones

### M1. Reference model and differential fuzzing

Write 'reference' implementation. Generate large volumes of orders (seeded, so any failure can be reproduced), with various characteristics, and feed to both it and the main implementation. Check all aspects of state of each order, and trades, are identical.

Done when: running as part of normal suite of tests; no outstanding differences, all with appropriate regression test.

### M2. Full order types

Implement remaining types of order and behaviour (partial fills in all cases, cancel-replace, self-trade prevention, opening and closing auctions), adding to reference as well.

Done when: all implemented in reference, no differences over 10m orders.

### M3. Performance

Change implementation of OrderBooks to use more suitable data structures, eliminate allocations in critical paths, and so on. Write benchmarks.

Done when: benchmarks show at least 500k orders per second, p99 less than 50us, and no differences.

### M4. Binary order gateway over TCP

Implement a compact binary protocol to receive orders via TCP as well as HTTP. Use Node's `net` module.

Done when: traders using this, rejecting invalid and oversized messages without affecting other connections.

### M5. UDP market data feed

Broadcast all changes to order books and trades, with sequence numbers, via UDP (multicast if available on loopback). Traders detecting lost messages and requesting re-transmission, or snapshot, and correctly reconstructing order books.

Done when: with up to 5% lost messages, traders reconstructing correct order books.

### M6. Journal and crash recovery

Log details of all orders and cancels received before acknowledging them, and on restart read log and restore state.

Done when: killing and restarting at various times, no lost or duplicate trades, order books correct.

### M7. Bots at scale and the replay page

Implement further types of trader. Web page to allow replay of trading over any period. 2000 traders trading OK for 30 minutes.

Done when: 2000 traders trading OK for 30 minutes, web page displaying correct order books and trades for any period.
