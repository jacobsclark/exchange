# Web test ids

Stable `data-testid` values used by the e2e tests. Prices displayed as ticks divided by 100, ie 2 dp.

| data-testid | Element | Notes |
|---|---|---|
| `symbol-tab` | header tab button, one per symbol | `data-symbol` holds the symbol; `aria-selected="true"` on the active tab |
| `book-ask-row` | ask level row in the depth ladder | rendered highest price first, so the best ask is the last row (nearest the middle) |
| `book-bid-row` | bid level row in the depth ladder | best (highest) bid first |
| `last-price` | last trade price between asks and bids | `–` when there is no trade yet |
| `spread` | best ask − best bid | `–` when either side is empty |
| `trade-row` | recent trades table row, newest first | row class is the aggressor side (`buy` / `sell`) |
| `order-trader` | trader id input | defaults to `web-user` |
| `order-side` | side select | `buy` / `sell` |
| `order-type` | type select | `limit` / `market` |
| `order-price` | price input, in currency units (e.g. `100.25`) | converted to ticks on submit; disabled for market orders |
| `order-quantity` | quantity input | integer |
| `order-submit` | submit button | |
| `order-result` | success message after a submit | order id, status and filled quantity |
| `order-error` | error message after a failed submit | contains the API error `code` in a `<code>` element |

Each row has 3 cells: price, quantity and number of orders.
