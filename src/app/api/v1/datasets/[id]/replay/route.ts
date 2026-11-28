import type { NextRequest } from 'next/server';
import type { Event, CaseInput } from '@/contracts';
import {
  replayQuerySchema,
  replaySnapshotSchema,
  replayTimelineSchema,
} from '@/contracts/handoff';
import { ok, failure, internalFailure, parseQuery } from '@/server/http';
import { defaultDatasetService } from '@/server/datasets';
import {
  buildCanonicalReplaySnapshot,
  buildCanonicalReplayTimeline,
} from '@/intelligence/replay';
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
    let cursor: number | null = null;

    if (searchParams.toString().length > 0) {
      let parsed: { cursor?: number };
      try {
        parsed = parseQuery(searchParams, replayQuerySchema);
      } catch (err: unknown) {
        if (err instanceof z.ZodError) {
          return failure(400, 'BAD_REQUEST', 'Invalid query parameters.', err.issues);
        }
        const message = err instanceof Error ? err.message : 'Invalid query parameters.';
        return failure(400, 'BAD_REQUEST', message);
      }

      if (parsed.cursor !== undefined) {
        if (!Number.isFinite(parsed.cursor) || !Number.isInteger(parsed.cursor) || parsed.cursor < 0) {
          return failure(400, 'BAD_REQUEST', 'Query parameter cursor must be a non-negative safe integer.');
        }
        cursor = parsed.cursor;
      }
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

      const validated = replaySnapshotSchema.parse(snapshot);

      return ok(
        validated,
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

    const validated = replayTimelineSchema.parse(timeline);

    return ok(
      validated,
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
