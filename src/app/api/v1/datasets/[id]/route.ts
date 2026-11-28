import { serverConfig } from '../../../../../server/config';
import { defaultDatasetService } from '../../../../../server/datasets';
import { failure, internalFailure, ok } from '../../../../../server/http';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    if (!id || typeof id !== 'string') {
      return failure(400, 'MALFORMED_REQUEST', 'Dataset ID is required.');
    }

    const dataset = await defaultDatasetService.getDatasetMetadata(id);
    if (!dataset) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    const config = serverConfig();
    return ok(
      dataset,
      {
        datasetId: dataset.datasetId,
        schemaVersion: dataset.schemaVersion || config.schemaVersion,
        engineVersion: dataset.engineVersion || config.engineVersion,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]:', error);
    }
    return internalFailure();
  }
}
