export const runtime = 'nodejs';

import type { NextRequest } from 'next/server';
import { defaultDatasetService } from '@/server/datasets';
import { failure, internalFailure, ok } from '@/server/http';
import { computeDatasetHistoricalRisks } from '@/intelligence/prediction';
import type { RiskResponse } from '@/contracts';

export async function GET(
  request: NextRequest | Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    const url = new URL(request.url);
    const asOfMsParam = url.searchParams.get('asOfMs');

    if (!asOfMsParam || asOfMsParam.trim().length === 0) {
      return failure(400, 'MALFORMED_REQUEST', 'Query parameter "asOfMs" is required.');
    }

    const asOfMs = Number(asOfMsParam);
    if (!Number.isFinite(asOfMs) || asOfMs < 0) {
      return failure(400, 'MALFORMED_REQUEST', 'Query parameter "asOfMs" must be a valid non-negative timestamp.');
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    const riskResponse: RiskResponse = computeDatasetHistoricalRisks(data.dataset, asOfMs);

    return ok(
      riskResponse,
      {
        datasetId: id,
        schemaVersion: data.metadata.schemaVersion,
        engineVersion: data.metadata.engineVersion,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/risk:', error);
    }
    return internalFailure();
  }
}
