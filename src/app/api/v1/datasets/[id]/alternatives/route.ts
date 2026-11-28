import type { NextRequest } from 'next/server';
import { getDatabase } from '@/server/database';
import { ok, failure } from '@/server/http';
import { analyzeRouteOptimization } from '@/intelligence/optimization';
import type { NormalizedDataset, Snapshot } from '@/contracts';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  if (!id || typeof id !== 'string' || id.trim().length === 0) {
    return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
  }

  try {
    const db = getDatabase();

    const snapshotRow = db
      .prepare(
        'SELECT result_json, engine_version FROM snapshots WHERE dataset_id = ? ORDER BY computed_at DESC LIMIT 1'
      )
      .get(id) as { result_json: string; engine_version: string } | undefined;

    const datasetRow = db
      .prepare('SELECT input_json, schema_version FROM datasets WHERE id = ?')
      .get(id) as { input_json: string; schema_version: string } | undefined;

    if (!snapshotRow || !datasetRow) {
      return failure(404, 'NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
    }

    const snapshot = JSON.parse(snapshotRow.result_json) as Snapshot;
    const dataset = JSON.parse(datasetRow.input_json) as NormalizedDataset;

    // Run compliance-aware route optimization analysis
    const optimization = analyzeRouteOptimization(snapshot.cases, dataset.cases, dataset.sop);

    return ok(
      optimization,
      {
        datasetId: id,
        schemaVersion: datasetRow.schema_version,
        engineVersion: snapshotRow.engine_version,
      }
    );
  } catch {
    return failure(500, 'INTERNAL_ERROR', 'A sanitized error occurred while analyzing route alternatives.');
  }
}
