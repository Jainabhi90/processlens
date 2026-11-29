import { accountDatasetService } from '@/server/datasets/account-service';
import { accountMode } from '@/server/auth';
import { failure, internalFailure, isSameOriginRequest, ok } from '@/server/http';
import { ENGINE_VERSION, SCHEMA_VERSION } from '@/contracts';
export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) {
  if (!accountMode()) return failure(404, 'NOT_ENABLED', 'Account mode is unavailable.');
  if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Use this workspace to import.');
  try {
    const report = await accountDatasetService.completeUpload((await context.params).id);
    if (report.status === 'rejected') return failure(422, 'INVALID_WORKBOOK', 'Workbook validation failed.', report);
    return ok(report, { datasetId: report.datasetId, schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION }, 201);
  } catch (error) { return internalFailure(error); }
}
export async function GET(_request: Request, context: Context) {
  if (!accountMode()) return failure(404, 'NOT_ENABLED', 'Account mode is unavailable.');
  try { return Response.json({ data: { url: await accountDatasetService.downloadOriginal((await context.params).id) } }, { headers: { 'Cache-Control': 'no-store' } }); } catch (error) { return internalFailure(error); }
}
export async function DELETE(request: Request, context: Context) {
  if (!accountMode()) return failure(404, 'NOT_ENABLED', 'Account mode is unavailable.');
  if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Use this workspace to delete.');
  try { await accountDatasetService.removeUpload((await context.params).id); return Response.json({ ok: true }); } catch (error) { return internalFailure(error); }
}
