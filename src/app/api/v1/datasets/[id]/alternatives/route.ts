import type { NextRequest } from 'next/server';
import { ok, failure } from '@/server/http';
import { analyzeRouteOptimization } from '@/intelligence/optimization';
import { defaultDatasetService } from '@/server/datasets';

export function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return context.params.then(async ({ id }) => {
    if (!id || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    try {
      const data = await defaultDatasetService.getDatasetSnapshot(id);
      if (!data) {
        return failure(404, 'NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
      }

      const { dataset, snapshot, metadata } = data;
      const optimization = analyzeRouteOptimization(snapshot.cases, dataset.cases, dataset.sop);

      return ok(
        optimization,
        {
          datasetId: metadata.datasetId,
          schemaVersion: metadata.schemaVersion,
          engineVersion: metadata.engineVersion,
        }
      );
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'A sanitized error occurred while analyzing route alternatives.');
    }
  });
}
