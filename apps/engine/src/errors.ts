// Convert all errors thrown by handlers to format expected by clients, ie { error: { code, message
// } }.

import type { ApiError, ErrorCode } from '@exchange/shared';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { ExchangeError } from './exchange';

export const STATUS_BY_CODE: Record<ErrorCode, number> = {
  validation_error: 400,
  unknown_symbol: 404,
  not_found: 404,
  not_cancellable: 409,
  internal_error: 500,
};

export function errorBody(code: ErrorCode, message: string): ApiError {
  return { error: { code, message } };
}

export function sendError(reply: FastifyReply, code: ErrorCode, message: string): FastifyReply {
  return reply.status(STATUS_BY_CODE[code]).send(errorBody(code, message));
}

/** One entry per field in error, for example "body.price: Expected number, received string". */
export function formatZodError(err: ZodError, where: string): string {
  return err.issues
    .map((issue) => {
      const path = [where, ...issue.path].join('.');
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

/**
 * Validation error, plus indication of which part of request caused it (body, query, params, and so
 * on).
 */
export class RequestValidationError extends Error {
  constructor(readonly zodError: ZodError, readonly where: 'body' | 'params' | 'query') {
    super(formatZodError(zodError, where));
    this.name = 'RequestValidationError';
  }
}

export function registerErrorHandlers(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | Error, request, reply) => {
    if (err instanceof ExchangeError) {
      return sendError(reply, err.code, err.message);
    }
    if (err instanceof RequestValidationError) {
      return sendError(reply, 'validation_error', err.message);
    }
    if (err instanceof ZodError) {
      return sendError(reply, 'validation_error', formatZodError(err, 'request'));
    }
    // Errors thrown directly by Fastify, for example invalid JSON, body too large, and so on. All
    // indicate invalid request.
    const statusCode = (err as FastifyError).statusCode;
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      return sendError(reply, 'validation_error', err.message);
    }
    request.log.error({ err }, 'unhandled error');
    return sendError(reply, 'internal_error', 'internal server error');
  });

  app.setNotFoundHandler((request, reply) => {
    return sendError(reply, 'not_found', `route ${request.method} ${request.url} not found`);
  });
}
