import type { NextRequest } from 'next/server';
import { ok, failure } from '@/server/http';
import { computeProcessAnalytics } from '@/intelligence/analytics';
import type { CaseInput, CaseResult, Event } from '@/contracts';
import { defaultDatasetService } from '@/server/datasets';

export function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // Await the route param Promise in Next.js 15/16 App Router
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
      const cases = snapshot.cases as unknown as CaseResult[];
      const caseInputs = dataset.cases as unknown as CaseInput[];
      const events = dataset.events as unknown as Event[];
      const analytics = computeProcessAnalytics(cases, caseInputs, events);

      return ok(
        analytics,
        {
          datasetId: metadata.datasetId,
          schemaVersion: metadata.schemaVersion,
          engineVersion: metadata.engineVersion,
        }
      );
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'Failed to retrieve analytics.');
    }
  });
}
