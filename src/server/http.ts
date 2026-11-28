import type { ApiError, ApiResult, Meta } from '../contracts';
import { z } from 'zod';

/** Preserve query validation before a caller can discard repeated values. */
export function parseQuery<T>(params: URLSearchParams, schema: z.ZodType<T>): T {
  const values: Record<string, string> = Object.create(null);
  for (const [key, value] of params) {
    if (Object.hasOwn(values, key)) {
      throw new z.ZodError([{ code: 'custom', path: [key], message: 'Repeated query parameter.' }]);
    }
    values[key] = value;
  }
  return schema.parse(values);
}

export function ok<T>(data: T, meta: Meta, status = 200) {
  const body: ApiResult<T> = { data, meta };
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function failure(status: number, code: string, message: string, details?: unknown) {
  const body: ApiError = { error: { code, message, ...(details === undefined ? {} : { details }) } };
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function internalFailure(_error?: unknown, message?: string) {
  return failure(500, 'INTERNAL_ERROR', message ?? 'An unexpected error occurred.');
}
