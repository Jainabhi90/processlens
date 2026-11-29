import { ENGINE_VERSION, SCHEMA_VERSION } from '@/contracts';
import { OFFICIAL_DEMO_SAMPLES } from '@/lib/demo-catalog';
import { ok } from '@/server/http';

export const runtime = 'nodejs';

const meta = {
  datasetId: null,
  schemaVersion: SCHEMA_VERSION,
  engineVersion: ENGINE_VERSION,
};

export async function GET() {
  return ok(OFFICIAL_DEMO_SAMPLES, meta);
}
