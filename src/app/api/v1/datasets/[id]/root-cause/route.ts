export const runtime = 'nodejs';

import type { NextRequest } from 'next/server';
import type { CaseInput, CaseResult, CohortFilter, Event, SOPStep } from '@/contracts';
import { caseFilterSchema } from '@/contracts';
import { selectCaseCohort } from '@/contracts/filters';
import { defaultDatasetService } from '@/server/datasets';
import { failure, internalFailure, ok } from '@/server/http';
import { investigateRootCauses, type InvestigationOptions } from '@/intelligence/root-cause';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'MALFORMED_REQUEST', 'Dataset ID is required.');
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    const url = new URL(request.url);
    const rawFilterQuery: Record<string, string> = {};
    const investigationOptions: InvestigationOptions = {};

    for (const [key, value] of url.searchParams.entries()) {
      if (key === 'minSampleSize') {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed > 0) investigationOptions.minSampleSize = parsed;
      } else if (key === 'delayThresholdPercentile') {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) investigationOptions.delayThresholdPercentile = parsed;
      } else if (key === 'explicitDelayThresholdMin') {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed >= 0) investigationOptions.explicitDelayThresholdMin = parsed;
      } else if (key === 'significanceLevel') {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed > 0 && parsed < 1) investigationOptions.significanceLevel = parsed;
      } else {
        if (key in rawFilterQuery) {
          return failure(400, 'INVALID_FILTER', 'Repeated query parameters are not supported.');
        }
        rawFilterQuery[key] = value;
      }
    }

    let casesToAnalyze: CaseResult[] = structuredClone(data.snapshot.cases) as CaseResult[];

    if (Object.keys(rawFilterQuery).length > 0) {
      const parsedFilter = caseFilterSchema.safeParse(rawFilterQuery);
      if (!parsedFilter.success) {
        return failure(400, 'INVALID_FILTER', 'Invalid query parameters provided.', parsedFilter.error.issues);
      }
      const cohortFilter: CohortFilter = parsedFilter.data;
      casesToAnalyze = selectCaseCohort(
        data.snapshot.cases,
        data.dataset.cases,
        cohortFilter
      );
    }

    const summary = investigateRootCauses(
      casesToAnalyze,
      structuredClone(data.dataset.cases) as CaseInput[],
      structuredClone(data.dataset.events) as Event[],
      structuredClone(data.dataset.sop) as SOPStep[],
      investigationOptions
    );

    return ok(
      summary,
      {
        datasetId: data.metadata.datasetId,
        schemaVersion: data.metadata.schemaVersion,
        engineVersion: data.metadata.engineVersion,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/root-cause:', error);
    }
    return internalFailure();
  }
}
