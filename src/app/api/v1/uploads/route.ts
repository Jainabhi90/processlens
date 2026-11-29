import { accountDatasetService, uploadInputSchema } from '@/server/datasets/account-service';
import { boundedJson } from '@/server/cloud-body';
import { accountMode } from '@/server/auth';
import { failure, internalFailure, isSameOriginRequest, parseQuery } from '@/server/http';
import { z } from 'zod';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  if (!accountMode()) return failure(404, 'NOT_ENABLED', 'Account mode is unavailable.');
  try {
    const query = parseQuery(new URL(request.url).searchParams, z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict());
    return Response.json({ data: await accountDatasetService.history(query.page) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return error instanceof z.ZodError ? failure(400, 'MALFORMED_REQUEST', 'Invalid history page.') : internalFailure(error); }
}
export async function POST(request: Request) {
  if (!accountMode()) return failure(404, 'NOT_ENABLED', 'Account mode is unavailable.');
  if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Use this workspace to upload.');
  try {
    const input = uploadInputSchema.safeParse(await boundedJson(request));
    if (!input.success) return failure(400, 'MALFORMED_REQUEST', 'Provide a single .xlsx filename, supported process and size up to 10 MiB.');
    return Response.json({ data: await accountDatasetService.beginUpload(input.data) }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return internalFailure(error); }
}
