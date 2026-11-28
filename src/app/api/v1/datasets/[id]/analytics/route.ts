import type { NextRequest } from 'next/server';
import { getDatabase } from '@/server/database';
import { ok, failure } from '@/server/http';
import { computeProcessAnalytics } from '@/intelligence/analytics';
import type { NormalizedDataset, Snapshot } from '@/contracts';

export function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // Await the route param Promise in Next.js 15/16 App Router
  return context.params.then(({ id }) => {
    if (!id || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    try {
      const db = getDatabase();

      // Retrieve snapshot
      const snapshotRow = db
        .prepare('SELECT result_json, engine_version FROM snapshots WHERE dataset_id = ? ORDER BY computed_at DESC LIMIT 1')
        .get(id) as { result_json: string; engine_version: string } | undefined;

      // Retrieve dataset
      const datasetRow = db
        .prepare('SELECT input_json, schema_version FROM datasets WHERE id = ?')
        .get(id) as { input_json: string; schema_version: string } | undefined;

      if (!snapshotRow || !datasetRow) {
        return failure(404, 'NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
      }

      const snapshot = JSON.parse(snapshotRow.result_json) as Snapshot;
      const dataset = JSON.parse(datasetRow.input_json) as NormalizedDataset;

      const analytics = computeProcessAnalytics(snapshot.cases, dataset.cases, dataset.events);

      return ok(
        analytics,
        {
          datasetId: id,
          schemaVersion: datasetRow.schema_version,
          engineVersion: snapshotRow.engine_version,
        }
      );
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'Failed to retrieve analytics.');
    }
  });
}
