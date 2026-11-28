import type { NextRequest } from 'next/server';
import { analyzeProcess } from '@/intelligence/discovery';
import type { CaseResult, SOPStep } from '@/contracts';
import { defaultDatasetService } from '@/server/datasets';
import { failure, ok } from '@/server/http';

export function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return context.params.then(async ({ id }) => {
    if (!id?.trim()) return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    try {
      const data = await defaultDatasetService.getDatasetSnapshot(id);
      if (!data) return failure(404, 'NOT_FOUND', `Dataset '${id}' not found.`);
      const { dataset, snapshot, metadata } = data;
      const cases = snapshot.cases as unknown as CaseResult[];
      const sop = dataset.sop as unknown as SOPStep[];
      return ok(analyzeProcess(cases, sop), {
        datasetId: metadata.datasetId,
        schemaVersion: metadata.schemaVersion,
        engineVersion: metadata.engineVersion,
      });
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'Failed to retrieve process discovery data.');
    }
  });
}
