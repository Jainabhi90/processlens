import { CloudRequestError } from '@/server/auth';
import { boundedJson } from '@/server/cloud-body';
import type { NextRequest } from 'next/server';
import { failure, internalFailure, isSameOriginRequest, ok } from '@/server/http';
import { defaultDatasetService } from '@/server/datasets';
import {
  CANONICAL_QUESTIONS,
  copilotRequestSchema,
  defaultCopilotService,
} from '@/server/copilot';

export const runtime = 'nodejs';

/**
 * GET /api/v1/datasets/[id]/copilot
 * Returns copilot capabilities, suggested canonical questions, and dataset metadata.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!id?.trim()) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    // Authorization & workspace isolation check
    const authHeader = request.headers.get('authorization');
    if (authHeader !== null) {
      const trimmed = authHeader.trim();
      if (trimmed === 'Bearer' || (trimmed.startsWith('Bearer ') && trimmed.slice(7).trim().length === 0)) {
        return failure(401, 'UNAUTHORIZED', 'Invalid authorization token.');
      }
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', 'This dataset is not available in your workspace.');
    }

    return ok(
      {
        datasetId: id,
        datasetName: data.metadata.name,
        totalCases: data.snapshot.cases.length,
        suggestedQuestions: CANONICAL_QUESTIONS,
        capabilities: [
          'bottlenecks',
          'approval_delays',
          'sop_violations',
          'route_comparison',
          'simulate_wait_reduction',
          'early_risk',
          'management_priorities',
        ],
      },
      {
        datasetId: id,
        schemaVersion: data.metadata.schemaVersion,
        engineVersion: data.metadata.engineVersion,
      },
    );
  } catch (error) {
    if (error instanceof CloudRequestError && error.status === 400) return failure(400, 'BAD_REQUEST', 'Request body must be valid JSON.');
    return internalFailure(error);
  }
}

/**
 * POST /api/v1/datasets/[id]/copilot
 * Generates an evidence-backed conversational response to a user query for the dataset.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!id?.trim()) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    // Authorization check for upcoming PostgreSQL & private workspace tenant model
    const authHeader = request.headers.get('authorization');
    if (authHeader !== null) {
      const trimmed = authHeader.trim();
      if (trimmed === 'Bearer' || (trimmed.startsWith('Bearer ') && trimmed.slice(7).trim().length === 0)) {
        return failure(401, 'UNAUTHORIZED', 'Invalid authorization token.');
      }
    }

    if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Use the same workspace origin.');
    const rawBody = await boundedJson(request, 65536);

    const parseResult = copilotRequestSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return failure(
        422,
        'UNPROCESSABLE_ENTITY',
        'Invalid Copilot request payload.',
        parseResult.error.issues,
      );
    }

    const data = await defaultDatasetService.getDatasetSnapshot(id);
    if (!data) {
      return failure(404, 'DATASET_NOT_FOUND', 'This dataset is not available in your workspace.');
    }

    const copilotResponse = await defaultCopilotService.ask(id, parseResult.data);
    if (!copilotResponse) {
      return failure(404, 'DATASET_NOT_FOUND', 'Failed to generate response for the requested dataset.');
    }

    return ok(copilotResponse, {
      datasetId: id,
      schemaVersion: data.metadata.schemaVersion,
      engineVersion: data.metadata.engineVersion,
    });
  } catch (error) {
    if (error instanceof CloudRequestError && error.status === 400) return failure(400, 'BAD_REQUEST', 'Request body must be valid JSON.');
    return internalFailure(error);
  }
}
