import type { NextRequest } from 'next/server';
import type { CaseInput, CaseResult, Event, SOPStep } from '@/contracts';
import { rootCauseQuerySchema } from '@/contracts';
import { ok, failure, parseQuery } from '@/server/http';
import { computeProcessAnalytics } from '@/intelligence/analytics';
import { defaultDatasetService } from '@/server/datasets';

export function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // Await the route param Promise in Next.js 15/16 App Router
  return context.params.then(async ({ id }) => {
    if (!id || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    try {
      parseQuery(request.nextUrl.searchParams, rootCauseQuerySchema);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Invalid query parameters.';
      return failure(400, 'BAD_REQUEST', message);
    }

    try {
      const data = await defaultDatasetService.getDatasetSnapshot(id);
      if (!data) {
        return failure(404, 'NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
      }

      const { dataset, snapshot, metadata } = data;
      const analytics = computeProcessAnalytics(
        structuredClone(snapshot.cases) as CaseResult[],
        structuredClone(dataset.cases) as CaseInput[],
        structuredClone(dataset.events) as Event[],
        structuredClone(dataset.sop) as unknown as SOPStep[]
      );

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
