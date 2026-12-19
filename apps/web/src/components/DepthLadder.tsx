import type { BookLevel, BookSnapshot } from '@exchange/shared';
import { formatPrice } from '../format.ts';

interface Props {
  book: BookSnapshot | null;
}

function Row({ level, side, max }: { level: BookLevel; side: 'bid' | 'ask'; max: number }) {
  const width = max > 0 ? `${(level.quantity / max) * 100}%` : '0%';
  return (
    <tr className={`level ${side}`} data-testid={side === 'ask' ? 'book-ask-row' : 'book-bid-row'}>
      <td className="num price">{formatPrice(level.price)}</td>
      <td className="num qty">
        <span className="bar" style={{ width }} aria-hidden="true" />
        <span className="qty-text">{level.quantity}</span>
      </td>
      <td className="num">{level.orders}</td>
    </tr>
  );
}

export function DepthLadder({ book }: Props) {
  if (!book) return <section className="panel ladder"><p className="muted">Loading book…</p></section>;

  const max = Math.max(0, ...book.bids.map((l) => l.quantity), ...book.asks.map((l) => l.quantity));
  // Asks returned lowest price first, so reverse to display with highest at top of column, ie best
  // ask adjacent to spread.
  const asks = [...book.asks].reverse();
  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;
  const spread = bestBid !== undefined && bestAsk !== undefined ? bestAsk - bestBid : null;

  return (
    <section className="panel ladder">
      <h2>Order book · {book.symbol}</h2>
      <table>
        <thead>
          <tr>
            <th className="num">Price</th>
            <th className="num">Quantity</th>
            <th className="num">Orders</th>
          </tr>
        </thead>
        <tbody>
          {asks.length === 0 && (
            <tr><td colSpan={3} className="muted empty">No asks</td></tr>
          )}
          {asks.map((l) => <Row key={`a${l.price}`} level={l} side="ask" max={max} />)}
          <tr className="mid">
            <td colSpan={3}>
              <div className="mid-inner">
              <span>Last <strong data-testid="last-price">{formatPrice(book.lastTradePrice)}</strong></span>
              <span>Spread <strong data-testid="spread">{formatPrice(spread)}</strong></span>
              </div>
            </td>
          </tr>
          {book.bids.map((l) => <Row key={`b${l.price}`} level={l} side="bid" max={max} />)}
          {book.bids.length === 0 && (
            <tr><td colSpan={3} className="muted empty">No bids</td></tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
