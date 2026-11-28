export const runtime = 'nodejs';
import { caseFilterSchema } from '../../../../../../contracts';
import { defaultDatasetService } from '../../../../../../server/datasets';
import { failure, internalFailure, ok } from '../../../../../../server/http';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    if (!id || typeof id !== 'string') {
      return failure(400, 'MALFORMED_REQUEST', 'Dataset ID is required.');
    }

    const metadata = await defaultDatasetService.getDatasetSnapshot(id);
    if (!metadata) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    const url = new URL(request.url);
    const rawQuery: Record<string, string> = {};
    for (const [key, value] of url.searchParams.entries()) {
      if (key in rawQuery) return failure(400, 'INVALID_FILTER', 'Repeated query parameters are not supported.');
      rawQuery[key] = value;
    }

    const parsedFilter = caseFilterSchema.safeParse(rawQuery);
    if (!parsedFilter.success) {
      return failure(400, 'INVALID_FILTER', 'Invalid query parameters provided.', parsedFilter.error.issues);
    }

    const casePage = await defaultDatasetService.listCases(id, parsedFilter.data);
    if (!casePage) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    return ok(
      casePage,
      {
        datasetId: id,
        schemaVersion: metadata.metadata.schemaVersion,
        engineVersion: metadata.metadata.engineVersion,
        filter: casePage.filter as Record<string, string | number>,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/cases:', error);
    }
    return internalFailure();
  }
}
