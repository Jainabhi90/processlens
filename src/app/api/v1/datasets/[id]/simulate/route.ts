import type { NextRequest } from 'next/server';
import type { CaseResult, CaseInput } from '@/contracts';
import { selectCaseCohort } from '@/contracts/filters';
import { simulationRequestSchema } from '@/contracts/handoff';
import { ok, failure, internalFailure } from '@/server/http';
import { defaultDatasetService } from '@/server/datasets';
import { simulateInterventions, simulateReduceWait } from '@/intelligence/simulation';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return failure(400, 'BAD_REQUEST', 'Request body must be valid JSON.');
    }

    let simPayload = rawBody;
    if (
      rawBody &&
      typeof rawBody === 'object' &&
      'activity' in rawBody &&
      'fraction' in rawBody &&
      !('interventions' in rawBody)
    ) {
      const { activity, fraction } = rawBody as { activity: unknown; fraction: unknown };
      if (typeof activity !== 'string' || !activity.trim()) {
        return failure(400, 'BAD_REQUEST', 'activity must be a non-empty string.');
      }
      const numFraction = Number(fraction);
      if (!Number.isFinite(numFraction) || numFraction < 0 || numFraction > 1) {
        return failure(400, 'BAD_REQUEST', 'fraction must be a finite number between 0 and 1.');
      }
      simPayload = {
        interventions: [
          {
            kind: 'reduceWait',
            activity: activity.trim(),
            fraction: numFraction,
          },
        ],
      };
    }

    const parseResult = simulationRequestSchema.safeParse(simPayload);
    if (!parseResult.success) {
      return failure(
        422,
        'UNPROCESSABLE_ENTITY',
        'Invalid simulation request payload.',
        parseResult.error.issues
      );
    }

    const simRequest = parseResult.data;

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
    }

    const { snapshot, dataset, metadata } = data;
    const cases = structuredClone(snapshot.cases) as CaseResult[];
    const inputs = structuredClone(dataset.cases) as CaseInput[];

    // Apply canonical cohort filter before simulation projection using selectCaseCohort
    const filteredCases = simRequest.filter
      ? selectCaseCohort(cases, inputs, simRequest.filter)
      : cases;

    const canonicalResult = simulateInterventions(filteredCases, simRequest);

    let enrichedResult: Record<string, unknown> = { ...canonicalResult };
    if (
      simRequest.interventions.length === 1 &&
      simRequest.interventions[0].kind === 'reduceWait' &&
      simRequest.interventions[0].activity
    ) {
      const singleRes = simulateReduceWait(filteredCases, {
        activity: simRequest.interventions[0].activity,
        fraction: simRequest.interventions[0].fraction,
      });
      enrichedResult = {
        ...canonicalResult,
        eligibleCaseCount: singleRes.eligibleCaseCount,
        rejectedCaseCount: singleRes.rejectedCaseCount,
        baselineTotalWaitMin: singleRes.baselineTotalWaitMin,
        projectedTotalWaitMin: singleRes.projectedTotalWaitMin,
        waitSavedMin: singleRes.waitSavedMin,
        cases: singleRes.cases,
        rejectedCases: singleRes.rejectedCases,
      };
    }

    return ok(
      enrichedResult,
      {
        datasetId: metadata.datasetId,
        schemaVersion: metadata.schemaVersion,
        engineVersion: metadata.engineVersion,
      }
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in POST /api/v1/datasets/[id]/simulate:', error);
    }
    return internalFailure();
  }
}
