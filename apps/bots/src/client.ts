// Minimal set of functions to communicate with the exchange. Uses global fetch function.

import type { ApiError, NewOrder, Order, SubmitResult } from '@exchange/shared';

const TIMEOUT_MS = 5000;

export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export class ExchangeClient {
  constructor(private readonly baseUrl: string) {}

  health(): Promise<{ ok: boolean }> {
    return this.request('GET', '/api/health');
  }

  symbols(): Promise<string[]> {
    return this.request('GET', '/api/symbols');
  }

  submit(order: NewOrder): Promise<SubmitResult> {
    return this.request('POST', '/api/orders', order);
  }

  cancel(orderId: string): Promise<Order> {
    return this.request('DELETE', `/api/orders/${encodeURIComponent(orderId)}`);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(this.baseUrl + path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let data: unknown = undefined;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      // Don't attempt to parse body as JSON. Handled below.
    }
    if (!res.ok) {
      const err = (data as ApiError | undefined)?.error;
      throw new ApiRequestError(res.status, err?.code ?? 'http_error', err?.message ?? `HTTP ${res.status}`);
    }
    return data as T;
  }
}
