import type { NextRequest } from 'next/server';
import { analyzeProcess } from '@/intelligence/discovery';
import type { NormalizedDataset, Snapshot } from '@/contracts';
import { getDatabase } from '@/server/database';
import { failure, ok } from '@/server/http';

export function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => {
    if (!id?.trim()) return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    try {
      const db = getDatabase();
      const snapshot = db.prepare('SELECT result_json, engine_version FROM snapshots WHERE dataset_id = ? ORDER BY computed_at DESC LIMIT 1').get(id) as { result_json: string; engine_version: string } | undefined;
      const dataset = db.prepare('SELECT input_json, schema_version FROM datasets WHERE id = ?').get(id) as { input_json: string; schema_version: string } | undefined;
      if (!snapshot || !dataset) return failure(404, 'NOT_FOUND', `Dataset '${id}' not found.`);
      const snapshotData = JSON.parse(snapshot.result_json) as Snapshot;
      const datasetData = JSON.parse(dataset.input_json) as NormalizedDataset;
      return ok(analyzeProcess(snapshotData.cases, datasetData.sop), { datasetId: id, schemaVersion: dataset.schema_version, engineVersion: snapshot.engine_version });
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'Failed to retrieve process discovery data.');
    }
  });
}
