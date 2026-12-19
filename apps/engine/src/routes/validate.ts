// Convenience functions to apply various Zod schemas to request data.

import type { z } from 'zod';
import { RequestValidationError } from '../errors';

export function parse<S extends z.ZodTypeAny>(
  schema: S,
  value: unknown,
  where: 'body' | 'params' | 'query',
): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new RequestValidationError(result.error, where);
  return result.data;
}
