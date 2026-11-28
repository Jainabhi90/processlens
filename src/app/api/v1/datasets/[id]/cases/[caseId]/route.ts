export const runtime = 'nodejs';
import { defaultDatasetService } from '../../../../../../../server/datasets';
import { failure, internalFailure, ok } from '../../../../../../../server/http';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; caseId: string }> }
) {
  try {
    const { id, caseId } = await context.params;

    if (!id || typeof id !== 'string') {
      return failure(400, 'MALFORMED_REQUEST', 'Dataset ID is required.');
    }
    if (!caseId || typeof caseId !== 'string') {
      return failure(400, 'MALFORMED_REQUEST', 'Case ID is required.');
    }

    const metadata = await defaultDatasetService.getDatasetSnapshot(id);
    if (!metadata) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    const caseDetail = await defaultDatasetService.getCase(id, caseId);
    if (!caseDetail) {
      return failure(404, 'CASE_NOT_FOUND', `Case "${caseId}" was not found in dataset "${id}".`);
    }

    return ok(
      caseDetail,
      {
        datasetId: id,
        schemaVersion: metadata.metadata.schemaVersion,
        engineVersion: metadata.metadata.engineVersion,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/cases/[caseId]:', error);
    }
    return internalFailure();
  }
}
