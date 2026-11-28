import type { NextRequest } from 'next/server';
import {
  simulationRequestSchema,
  selectCaseCohort,
  type CaseResult,
  type CaseInput,
  type SOPStep,
  type ConformanceResult,
} from '@/contracts';
import { executeSimulation } from '@/intelligence/simulation';
import { defaultDatasetService } from '@/server/datasets';
import { failure, ok } from '@/server/http';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.trim().length === 0) {
    return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure(400, 'BAD_REQUEST', 'Invalid JSON request payload.');
  }

  const parsed = simulationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return failure(400, 'VALIDATION_ERROR', 'Invalid simulation request parameters.', {
      issues: parsed.error.issues,
    });
  }

  try {
    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
    }

    const { dataset, snapshot, conformance, metadata } = data;

    // Apply cohort filter
    const filteredCases = selectCaseCohort(
      snapshot.cases as CaseResult[],
      dataset.cases as CaseInput[],
      parsed.data.filter
    );

    const simulationResult = executeSimulation(
      filteredCases,
      parsed.data,
      dataset.cases as CaseInput[],
      dataset.sop as SOPStep[],
      conformance as ConformanceResult[]
    );

    return ok(simulationResult, {
      datasetId: metadata.datasetId,
      schemaVersion: metadata.schemaVersion,
      engineVersion: metadata.engineVersion,
    });
  } catch {
    return failure(500, 'INTERNAL_ERROR', 'A sanitized error occurred while executing simulation.');
  }
}
