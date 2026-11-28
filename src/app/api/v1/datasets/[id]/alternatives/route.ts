import type { SOPStep, ConformanceResult } from '@/contracts';
import type { NextRequest } from 'next/server';
import { cohortFilterSchema, selectCaseCohort } from '@/contracts';
import { ok, failure, parseQuery } from '@/server/http';
import { analyzeRouteOptimization } from '@/intelligence/optimization';
import { defaultDatasetService } from '@/server/datasets';
export const runtime = 'nodejs';
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!id?.trim()) return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
  let filter;
  try { filter = parseQuery(request.nextUrl.searchParams, cohortFilterSchema); }
  catch { return failure(400, 'BAD_REQUEST', 'Invalid cohort filters.'); }
  try {
    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) return failure(404, 'NOT_FOUND', 'This dataset is not available in your workspace.');
    const cases = selectCaseCohort(data.snapshot.cases, data.dataset.cases, filter);
    const ids = new Set(cases.map(c => c.caseId));
    const optimization = analyzeRouteOptimization(cases,
      structuredClone(data.dataset.cases.filter(c => ids.has(c.caseId))),
      data.dataset.sop.map(step => ({ ...step })) as SOPStep[], structuredClone(data.conformance.filter(c => ids.has(c.caseId))) as ConformanceResult[]);
    return ok(optimization, { datasetId: id, schemaVersion: data.metadata.schemaVersion, engineVersion: data.metadata.engineVersion });
  } catch { return failure(500, 'INTERNAL_ERROR', 'Route comparisons could not be loaded. Please try again.'); }
}
