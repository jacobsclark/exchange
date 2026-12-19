import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookSnapshot, Trade } from '@exchange/shared';
import { api, ApiRequestError } from './api.ts';
import { usePolling } from './usePolling.ts';
import { SymbolTabs } from './components/SymbolTabs.tsx';
import { DepthLadder } from './components/DepthLadder.tsx';
import { TradesTable } from './components/TradesTable.tsx';
import { OrderTicket } from './components/OrderTicket.tsx';

const POLL_MS = 1000;

function describe(err: unknown): string {
  return err instanceof ApiRequestError ? `${err.code}: ${err.message}` : String(err);
}

export function App() {
  const [symbols, setSymbols] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [book, setBook] = useState<BookSnapshot | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [error, setError] = useState<string | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    api
      .symbols()
      .then((list) => {
        setSymbols(list);
        setSelected((cur) => cur ?? list[0] ?? null);
      })
      .catch((e: unknown) => setError(describe(e)));
  }, []);

  const refresh = useCallback(async () => {
    if (!selected) return;
    try {
      const [b, t] = await Promise.all([api.book(selected), api.trades(selected)]);
      // Ignore responses relating to a stock no longer selected.
      if (selectedRef.current !== selected) return;
      setBook(b);
      setTrades(t);
      setError(null);
    } catch (e) {
      setError(describe(e));
    }
  }, [selected]);

  usePolling(refresh, POLL_MS, [refresh]);

  function select(symbol: string) {
    if (symbol === selected) return;
    setBook(null);
    setTrades([]);
    setSelected(symbol);
  }

  return (
    <div className="app">
      <header className="header">
        <h1>Exchange</h1>
        <SymbolTabs symbols={symbols} selected={selected} onSelect={select} />
      </header>
      {error && <div className="banner" role="alert">{error}</div>}
      {selected ? (
        <main className="grid">
          <DepthLadder book={book} />
          <TradesTable trades={trades} />
          <OrderTicket symbol={selected} onSubmitted={() => void refresh()} />
        </main>
      ) : (
        <p className="muted">Loading symbols…</p>
      )}
    </div>
  );
}
