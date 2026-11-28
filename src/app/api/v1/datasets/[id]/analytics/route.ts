import type { SOPStep } from '@/contracts';
import type { NextRequest } from 'next/server';
import { cohortFilterSchema, rootCauseQuerySchema, selectCaseCohort } from '@/contracts';
import { ok, failure, parseQuery } from '@/server/http';
import { computeProcessAnalytics } from '@/intelligence/analytics';
import { defaultDatasetService } from '@/server/datasets';
export const runtime = 'nodejs';
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!id?.trim()) return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
  let parsed;
  try { parsed = parseQuery(request.nextUrl.searchParams, rootCauseQuerySchema); }
  catch { return failure(400, 'BAD_REQUEST', 'Invalid query parameters.'); }
  const { minSampleSize, delayThresholdPercentile, explicitDelayThresholdMin, significanceLevel, ...candidate } = parsed;
  const filter = cohortFilterSchema.safeParse(candidate);
  if (!filter.success) return failure(400, 'BAD_REQUEST', 'Invalid cohort filters.');
  try {
    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) return failure(404, 'NOT_FOUND', 'This dataset is not available in your workspace.');
    const cases = selectCaseCohort(data.snapshot.cases, data.dataset.cases, filter.data);
    const ids = new Set(cases.map(c => c.caseId));
    const analytics = computeProcessAnalytics(cases,
      structuredClone(data.dataset.cases.filter(c => ids.has(c.caseId))),
      structuredClone(data.dataset.events.filter(e => ids.has(e.caseId))),
      data.dataset.sop.map(step => ({ ...step })) as SOPStep[],
      { minSampleSize, delayThresholdPercentile, explicitDelayThresholdMin, significanceLevel });
    return ok(analytics, { datasetId: id, schemaVersion: data.metadata.schemaVersion, engineVersion: data.metadata.engineVersion });
  } catch { return failure(500, 'INTERNAL_ERROR', 'Analytics could not be loaded. Please try again.'); }
}
