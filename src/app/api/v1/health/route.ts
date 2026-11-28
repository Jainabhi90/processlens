import { ENGINE_VERSION, SCHEMA_VERSION } from '@/contracts';
import { datasetService } from '@/server/datasets';
import { serverConfig } from '@/server/config';
import { failure, ok } from '@/server/http';
export const runtime = 'nodejs';
export async function GET() {
  try {
    // Exercise the configured storage, rather than reporting process liveness.
    if (process.env.SUPABASE_URL || process.env.VERCEL) {
      if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) throw new Error('Storage configuration missing.');
      const response = await fetch(new URL('/rest/v1/processlens_datasets?select=dataset_id&limit=0', process.env.SUPABASE_URL), {
        headers: { apikey: process.env.SUPABASE_SECRET_KEY }, cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Storage check failed.');
    } else { await datasetService.listDatasets(); }
    return ok({ status: 'ok', storage: process.env.SUPABASE_URL ? 'durable' : 'local', maxUploadBytes: serverConfig().maxUploadBytes }, {
      datasetId: null, schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION,
    });
  } catch {
    return failure(503, 'STORAGE_UNAVAILABLE', 'The workspace is temporarily unavailable. Please try again shortly.');
  }
}
