import { list } from '@vercel/blob';
import { ENGINE_VERSION, SCHEMA_VERSION } from '@/contracts';
import { datasetService } from '@/server/datasets';
import { serverConfig } from '@/server/config';
import { failure, ok } from '@/server/http';
export const runtime = 'nodejs';
export async function GET() {
  const diagnostic: { stage: string; missing?: string[]; upstreamStatus?: number } = { stage: 'local-storage' };
  try {
    // Exercise the configured storage, rather than reporting process liveness.
    if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
      diagnostic.stage = 'private-storage';
      await list({ prefix: 'health/', limit: 1 });
    } else if (process.env.SUPABASE_URL || process.env.VERCEL) {
      diagnostic.stage = 'configuration';
      const missing = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'].filter(name => !process.env[name]);
      if (missing.length) { diagnostic.missing = missing; throw new Error('Storage configuration missing.'); }
      diagnostic.stage = 'connection';
      const response = await fetch(new URL('/rest/v1/processlens_datasets?select=dataset_id&limit=0', process.env.SUPABASE_URL), {
        headers: { apikey: process.env.SUPABASE_SECRET_KEY! }, cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        diagnostic.stage = 'upstream-response';
        diagnostic.upstreamStatus = response.status;
        throw new Error('Storage check failed.');
      }
    } else { await datasetService.listDatasets(); }
    return ok({ status: 'ok', storage: process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || process.env.SUPABASE_URL ? 'durable' : 'local', maxUploadBytes: serverConfig().maxUploadBytes }, {
      datasetId: null, schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION,
    });
  } catch {
    // Allowlist operational context. Never log env values, response bodies or cookies.
    console.error('ProcessLens storage health failed', diagnostic);
    return failure(503, 'STORAGE_UNAVAILABLE', 'The workspace is temporarily unavailable. Please try again shortly.');
  }
}
