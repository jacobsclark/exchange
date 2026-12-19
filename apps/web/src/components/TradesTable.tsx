import type { Trade } from '@exchange/shared';
import { formatPrice, formatTime } from '../format.ts';

export function TradesTable({ trades }: { trades: Trade[] }) {
  return (
    <section className="panel trades">
      <h2>Recent trades</h2>
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th className="num">Price</th>
            <th className="num">Quantity</th>
            <th>Aggressor</th>
          </tr>
        </thead>
        <tbody>
          {trades.length === 0 && (
            <tr><td colSpan={4} className="muted empty">No trades yet</td></tr>
          )}
          {trades.map((t) => (
            <tr key={t.id} data-testid="trade-row" className={t.aggressorSide}>
              <td>{formatTime(t.timestamp)}</td>
              <td className="num">{formatPrice(t.price)}</td>
              <td className="num">{t.quantity}</td>
              <td className={`side ${t.aggressorSide}`}>{t.aggressorSide}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
