import { ENGINE_VERSION, SCHEMA_VERSION, scenarioSchema } from '../../../../contracts';
import { serverConfig } from '../../../../server/config';
import { datasetService, OversizedUploadError, StorageUnavailableError } from '../../../../server/datasets';
import { failure, internalFailure, ok, isSameOriginRequest } from '../../../../server/http';
import { accountMode, requireUser } from '@/server/auth';
export const runtime = 'nodejs';
const meta = { datasetId: null, schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION };
export async function GET() {
  try { return ok(await datasetService.listDatasets(), meta); } catch (error) { return error instanceof StorageUnavailableError ? failure(503, 'STORAGE_UNAVAILABLE', error.message) : internalFailure(error); }
}
export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Upload from this workspace only.');
    if (accountMode()) await requireUser();
    const config = serverConfig();
    const limit = config.maxUploadBytes + 65536;
    const length = request.headers.get('content-length');
    if (length && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) return failure(400, 'MALFORMED_REQUEST', 'Invalid content length.');
    if (length && Number(length) > limit) return failure(413, 'PAYLOAD_TOO_LARGE', 'Upload exceeds size limit.');
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;')) return failure(400, 'MALFORMED_REQUEST', 'Expected multipart form data.');
    if (!request.body) return failure(400, 'MALFORMED_REQUEST', 'Missing request body.');
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) { await reader.cancel(); return failure(413, 'PAYLOAD_TOO_LARGE', 'Upload exceeds size limit.'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    let form: FormData;
    try { form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': request.headers.get('content-type')! } }).formData(); }
    catch { return failure(400, 'MALFORMED_REQUEST', 'Unable to parse multipart form data.'); }
    const scenario = scenarioSchema.safeParse(form.get('scenario'));
    const file = form.get('file');
    if (!scenario.success || !(file instanceof Blob) || form.getAll('file').length !== 1 || form.getAll('scenario').length !== 1 || [...form.keys()].some(k => k !== 'file' && k !== 'scenario')) return failure(400, 'MALFORMED_REQUEST', 'Provide one workbook and a supported scenario.');
    if (file.size > config.maxUploadBytes) return failure(413, 'PAYLOAD_TOO_LARGE', 'Upload exceeds size limit.');
    const report = await datasetService.importWorkbook(new Uint8Array(await file.arrayBuffer()), { name: file instanceof File ? file.name : 'Workbook', scenario: scenario.data });
    if (report.status === 'rejected' || !report.datasetId) return failure(422, 'INVALID_WORKBOOK', 'Workbook validation failed.', report);
    return ok(report, { ...meta, datasetId: report.datasetId }, 201);
  } catch (error) {
    if (error instanceof OversizedUploadError) return failure(413, 'PAYLOAD_TOO_LARGE', 'Upload exceeds size limit.');
    if (error instanceof StorageUnavailableError) return failure(503, 'STORAGE_UNAVAILABLE', error.message);
    return internalFailure(error);
  }
}
