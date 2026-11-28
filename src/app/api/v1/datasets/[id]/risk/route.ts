import type { NextRequest } from 'next/server';
import type { Event, CaseInput, SOPStep } from '@/contracts';
import { riskQuerySchema, riskResponseSchema } from '@/contracts/handoff';
import { ok, failure, internalFailure, parseQuery } from '@/server/http';
import { defaultDatasetService } from '@/server/datasets';
import { computeHistoricalRisks } from '@/intelligence/prediction';
import { z } from 'zod';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    const { searchParams } = new URL(request.url);
    let parsed: { asOfMs: number };
    try {
      parsed = parseQuery(searchParams, riskQuerySchema);
    } catch (err: unknown) {
      if (err instanceof z.ZodError) {
        return failure(400, 'BAD_REQUEST', 'Invalid query parameters.', err.issues);
      }
      const message = err instanceof Error ? err.message : 'Invalid query parameters.';
      return failure(400, 'BAD_REQUEST', message);
    }

    const asOfMs = parsed.asOfMs;
    if (!Number.isFinite(asOfMs) || !Number.isInteger(asOfMs) || asOfMs <= 0) {
      return failure(400, 'BAD_REQUEST', 'Query parameter asOfMs must be a positive finite integer.');
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
    }

    const { dataset, metadata } = data;
    const riskResponse = computeHistoricalRisks(
      id,
      asOfMs,
      dataset.events as Event[],
      dataset.cases as CaseInput[],
      { sopSteps: dataset.sop as unknown as SOPStep[] }
    );

    const validatedResponse = riskResponseSchema.parse(riskResponse);

    return ok(
      validatedResponse,
      {
        datasetId: metadata.datasetId,
        schemaVersion: metadata.schemaVersion,
        engineVersion: metadata.engineVersion,
      }
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/risk:', error);
    }
    return internalFailure();
  }
}
