import type { NextRequest } from 'next/server';
import { adaptConformanceToComplianceData } from '@/components/workspace/compliance';
import { defaultDatasetService } from '@/server/datasets';
import { failure, ok } from '@/server/http';

export const runtime = 'nodejs';

export function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return context.params.then(async ({ id }) => {
    if (!id || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    try {
      const data = await defaultDatasetService.getDatasetSnapshot(id);
      if (!data) {
        return failure(404, 'NOT_FOUND', `Dataset '${id}' not found.`);
      }

      const { metadata, snapshot, conformance } = data;
      const complianceData = adaptConformanceToComplianceData(
        metadata.name || metadata.datasetId,
        snapshot.cases.length,
        conformance,
        snapshot.cases,
      );

      return ok(complianceData, {
        datasetId: metadata.datasetId,
        schemaVersion: metadata.schemaVersion,
        engineVersion: metadata.engineVersion,
      });
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'Failed to retrieve compliance findings.');
    }
  });
}
