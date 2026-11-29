import type { NextRequest } from 'next/server';
import type { ConformanceResult, SOPStep } from '@/contracts';
import { cohortFilterSchema, selectCaseCohort } from '@/contracts';
import { defaultDatasetService } from '@/server/datasets';
import { failure, ok, parseQuery } from '@/server/http';
import { computeProcessAnalytics } from '@/intelligence/analytics';
import { analyzeRouteOptimization } from '@/intelligence/optimization';
import { simulateInterventions } from '@/intelligence/simulation';
import {
  calculateProcessHealth,
  derivePrioritizedOpportunities,
  deriveRecommendedActions,
  extractCriticalComplianceFindings,
  extractHistoricalRiskWarnings,
  extractTopBottlenecks,
  runExecutiveSimulations,
} from '@/components/executive/calculations';
import type { ExecutiveDashboardPayload } from '@/components/executive/types';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
    let filter;
    try {
      filter = parseQuery(searchParams, cohortFilterSchema);
    } catch {
      return failure(400, 'BAD_REQUEST', 'Invalid cohort filters.');
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'NOT_FOUND', 'This dataset is not available in your workspace.');
    }

    const cohortCases = selectCaseCohort(data.snapshot.cases, data.dataset.cases, filter);
    const cohortCaseIds = new Set(cohortCases.map((c) => c.caseId));

    const cohortInputs = structuredClone(
      data.dataset.cases.filter((c) => cohortCaseIds.has(c.caseId))
    );
    const cohortEvents = structuredClone(
      data.dataset.events.filter((e) => cohortCaseIds.has(e.caseId))
    );
    const sop = data.dataset.sop.map((step) => ({ ...step })) as SOPStep[];
    const cohortConformance = structuredClone(
      data.conformance.filter((c) => cohortCaseIds.has(c.caseId))
    ) as ConformanceResult[];

    // 1. Compute Analytics
    const analytics = computeProcessAnalytics(cohortCases, cohortInputs, cohortEvents, sop);

    // 2. Compute Optimization
    let optimization = null;
    try {
      optimization = analyzeRouteOptimization(cohortCases, cohortInputs, sop, cohortConformance);
    } catch {
      // Optimization is resilient if route size is small
    }

    // 3. Compute Executive Insights
    const health = calculateProcessHealth(cohortCases, cohortInputs, cohortConformance, analytics);
    const complianceFindings = extractCriticalComplianceFindings(cohortConformance, cohortCases);
    const bottlenecks = extractTopBottlenecks(analytics, cohortCases);
    const risks = extractHistoricalRiskWarnings(cohortCases, cohortInputs, analytics);
    const scenario = data.dataset?.scenario || 'procurement';
    const opportunities = derivePrioritizedOpportunities(optimization, bottlenecks, complianceFindings, cohortCases);
    const actions = deriveRecommendedActions(opportunities, complianceFindings, bottlenecks, scenario);
    const simulations = runExecutiveSimulations(cohortCases, bottlenecks);

    const payload: ExecutiveDashboardPayload = {
      datasetId: id,
      datasetName: data.metadata.name,
      scenario,
      cohortFilters: filter,
      health,
      complianceFindings,
      bottlenecks,
      risks,
      opportunities,
      actions,
      simulations,
    };

    return ok(payload, {
      datasetId: id,
      schemaVersion: data.metadata.schemaVersion,
      engineVersion: data.metadata.engineVersion,
    });
  } catch (err: unknown) {
    if (err instanceof Error) console.error('EXECUTIVE ROUTE ERROR STACK:', err.stack);
    const message = err instanceof Error ? err.message : 'Failed to generate executive intelligence.';
    return failure(500, 'INTERNAL_ERROR', message);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return failure(400, 'BAD_REQUEST', 'Request body must be valid JSON.');
    }

    if (!body || typeof body !== 'object') {
      return failure(400, 'BAD_REQUEST', 'Invalid simulation payload.');
    }

    const { activity, fraction } = body as { activity?: unknown; fraction?: unknown };
    if (typeof activity !== 'string' || !activity.trim()) {
      return failure(400, 'BAD_REQUEST', 'Activity name is required.');
    }
    if (typeof fraction !== 'number' || !Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
      return failure(400, 'BAD_REQUEST', 'Fraction must be a number between 0 and 1.');
    }

    const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
    let filter;
    try {
      filter = parseQuery(searchParams, cohortFilterSchema);
    } catch {
      // Default to empty filter if unspecified
      filter = {};
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'NOT_FOUND', 'This dataset is not available in your workspace.');
    }

    const cohortCases = selectCaseCohort(data.snapshot.cases, data.dataset.cases, filter);
    const result = simulateInterventions(cohortCases, {
      interventions: [
        {
          kind: 'reduceWait',
          activity: activity.trim(),
          fraction,
        },
      ],
    });

    return ok(result, {
      datasetId: id,
      schemaVersion: data.metadata.schemaVersion,
      engineVersion: data.metadata.engineVersion,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Simulation failed.';
    return failure(500, 'INTERNAL_ERROR', message);
  }
}
