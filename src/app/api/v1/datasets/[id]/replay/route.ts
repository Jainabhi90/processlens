import type { NextRequest } from 'next/server';
import type { Event, CaseInput } from '@/contracts';
import { replayQuerySchema } from '@/contracts/handoff';
import { ok, failure, internalFailure } from '@/server/http';
import { defaultDatasetService } from '@/server/datasets';
import {
  buildCanonicalReplaySnapshot,
  buildCanonicalReplayTimeline,
} from '@/intelligence/replay';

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
    const cursorParam = searchParams.get('cursor') ?? searchParams.get('cursorMs') ?? searchParams.get('asOfMs');

    let cursor: number | null = null;
    if (cursorParam !== null) {
      const parsed = replayQuerySchema.safeParse({ cursor: cursorParam });
      if (!parsed.success || parsed.data.cursor === undefined || parsed.data.cursor < 0) {
        return failure(400, 'BAD_REQUEST', 'Query parameter cursor must be a non-negative safe integer.');
      }
      cursor = parsed.data.cursor;
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset or snapshot '${id}' not found.`);
    }

    const { dataset, metadata } = data;

    if (cursor !== null) {
      const snapshot = buildCanonicalReplaySnapshot(
        id,
        dataset.events as Event[],
        dataset.cases as CaseInput[],
        cursor,
        {
          riskOptions: {
            sopSteps: dataset.sop,
          },
        }
      );

      return ok(
        snapshot,
        {
          datasetId: metadata.datasetId,
          schemaVersion: metadata.schemaVersion,
          engineVersion: metadata.engineVersion,
        }
      );
    }

    // Default: build full deterministic timeline
    const timeline = buildCanonicalReplayTimeline(
      id,
      dataset.events as Event[],
      dataset.cases as CaseInput[]
    );

    return ok(
      timeline,
      {
        datasetId: metadata.datasetId,
        schemaVersion: metadata.schemaVersion,
        engineVersion: metadata.engineVersion,
      }
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/replay:', error);
    }
    return internalFailure();
  }
}
