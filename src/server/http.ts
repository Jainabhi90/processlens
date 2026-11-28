import type { ApiError, ApiResult, Meta } from '../contracts';

export function ok<T>(data: T, meta: Meta, status = 200) {
  const body: ApiResult<T> = { data, meta };
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function failure(status: number, code: string, message: string, details?: unknown) {
  const body: ApiError = { error: { code, message, ...(details === undefined ? {} : { details }) } };
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function internalFailure() {
  return failure(500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
}
