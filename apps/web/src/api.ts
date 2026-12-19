import type { ApiError, BookSnapshot, ErrorCode, NewOrder, SubmitResult, Trade } from '@exchange/shared';

/**
 * Thrown if any request to exchange fails. code will be one of the expected error codes, or a
 * client-side error.
 */
export class ApiRequestError extends Error {
  readonly code: ErrorCode | 'network_error';
  readonly status: number;
  constructor(code: ErrorCode | 'network_error', message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
  }
}

function isApiError(body: unknown): body is ApiError {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const err = (body as { error: unknown }).error;
  return typeof err === 'object' && err !== null && 'code' in err;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (e) {
    throw new ApiRequestError('network_error', e instanceof Error ? e.message : String(e), 0);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (isApiError(body)) throw new ApiRequestError(body.error.code, body.error.message, res.status);
    throw new ApiRequestError('internal_error', `HTTP ${res.status}`, res.status);
  }
  return body as T;
}

export const api = {
  symbols: () => request<string[]>('/symbols'),
  book: (symbol: string, depth = 10) =>
    request<BookSnapshot>(`/book/${encodeURIComponent(symbol)}?depth=${depth}`),
  trades: (symbol: string, limit = 50) =>
    request<Trade[]>(`/trades?symbol=${encodeURIComponent(symbol)}&limit=${limit}`),
  submitOrder: (order: NewOrder) =>
    request<SubmitResult>('/orders', { method: 'POST', body: JSON.stringify(order) }),
};
