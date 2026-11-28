export const runtime = 'nodejs';

import type { NextRequest } from 'next/server';
import { defaultDatasetService } from '@/server/datasets';
import { failure, internalFailure, ok } from '@/server/http';
import {
  computeReplayTimeline,
  computeCanonicalReplaySnapshot,
} from '@/intelligence/replay';
import type { ReplaySnapshot, ReplayTimeline } from '@/contracts';

export async function GET(
  request: NextRequest | Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    const url = new URL(request.url);
    const cursorParam = url.searchParams.get('cursor');

    if (cursorParam !== null && cursorParam.trim().length > 0) {
      const cursorMs = Number(cursorParam);
      if (!Number.isFinite(cursorMs)) {
        return failure(400, 'MALFORMED_REQUEST', 'Query parameter "cursor" must be a valid timestamp in milliseconds.');
      }

      const replaySnapshot: ReplaySnapshot = computeCanonicalReplaySnapshot(
        id,
        data.dataset.events,
        data.dataset.cases,
        cursorMs,
        data.dataset.sop
      );

      return ok(
        replaySnapshot,
        {
          datasetId: id,
          schemaVersion: data.metadata.schemaVersion,
          engineVersion: data.metadata.engineVersion,
        },
        200
      );
    }

    // No cursor provided: return ReplayTimeline
    const replayTimeline: ReplayTimeline = computeReplayTimeline(
      id,
      data.dataset.events,
      data.dataset.cases
    );

    return ok(
      replayTimeline,
      {
        datasetId: id,
        schemaVersion: data.metadata.schemaVersion,
        engineVersion: data.metadata.engineVersion,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/replay:', error);
    }
    return internalFailure();
  }
}
