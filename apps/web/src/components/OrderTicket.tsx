import { useState, type FormEvent } from 'react';
import type { NewOrder, OrderType, Side, SubmitResult } from '@exchange/shared';
import { api, ApiRequestError } from '../api.ts';
import { formatPrice } from '../format.ts';

interface Props {
  symbol: string;
  onSubmitted?: () => void;
}

type Outcome =
  | { kind: 'ok'; result: SubmitResult }
  | { kind: 'error'; code: string; message: string };

export function OrderTicket({ symbol, onSubmitted }: Props) {
  const [traderId, setTraderId] = useState('web-user');
  const [side, setSide] = useState<Side>('buy');
  const [type, setType] = useState<OrderType>('limit');
  const [price, setPrice] = useState('100.00');
  const [quantity, setQuantity] = useState('10');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const order: NewOrder = { traderId: traderId.trim(), symbol, side, type, quantity: Number(quantity) };
    // User inputs price in currency units. Convert to ticks.
    if (type === 'limit') order.price = Math.round(Number(price) * 100);
    setBusy(true);
    try {
      const result = await api.submitOrder(order);
      setOutcome({ kind: 'ok', result });
      onSubmitted?.();
    } catch (err) {
      if (err instanceof ApiRequestError) setOutcome({ kind: 'error', code: err.code, message: err.message });
      else setOutcome({ kind: 'error', code: 'unknown', message: String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel ticket">
      <h2>Order ticket · {symbol}</h2>
      <form onSubmit={submit} noValidate>
        <label>
          Trader
          <input data-testid="order-trader" value={traderId} onChange={(e) => setTraderId(e.target.value)} />
        </label>
        <label>
          Side
          <select data-testid="order-side" value={side} onChange={(e) => setSide(e.target.value as Side)}>
            <option value="buy">buy</option>
            <option value="sell">sell</option>
          </select>
        </label>
        <label>
          Type
          <select data-testid="order-type" value={type} onChange={(e) => setType(e.target.value as OrderType)}>
            <option value="limit">limit</option>
            <option value="market">market</option>
          </select>
        </label>
        <label>
          Price
          <input
            data-testid="order-price"
            type="number"
            step="0.01"
            min="0.01"
            value={price}
            disabled={type === 'market'}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label>
          Quantity
          <input
            data-testid="order-quantity"
            type="number"
            step="1"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
        <button type="submit" data-testid="order-submit" className={`submit ${side}`} disabled={busy}>
          {busy ? 'Sending…' : `${side === 'buy' ? 'Buy' : 'Sell'} ${symbol}`}
        </button>
      </form>
      {outcome?.kind === 'ok' && (
        <p className="result ok" data-testid="order-result">
          {outcome.result.order.id} {outcome.result.order.status} · filled{' '}
          {outcome.result.order.quantity - outcome.result.order.remaining}/{outcome.result.order.quantity}
          {outcome.result.trades.length > 0 &&
            ` in ${outcome.result.trades.length} trade(s), last at ${formatPrice(outcome.result.trades.at(-1)?.price)}`}
        </p>
      )}
      {outcome?.kind === 'error' && (
        <p className="result error" data-testid="order-error">
          <code>{outcome.code}</code> {outcome.message}
        </p>
      )}
    </section>
  );
}
