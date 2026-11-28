import { datasetService } from '@/server/datasets';
import { failure, internalFailure, ok } from '@/server/http';
export const runtime = 'nodejs';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const data = await datasetService.getDatasetSnapshot(id);
    if (!data) return failure(404, 'DATASET_NOT_FOUND', 'This dataset is not available in your workspace.');
    return ok({ datasetLabel: data.metadata.name, conformance: data.conformance,
      cases: data.dataset.cases.map(c => ({ caseId: c.caseId, status: c.status })) }, {
      datasetId: id, schemaVersion: data.metadata.schemaVersion, engineVersion: data.metadata.engineVersion,
    });
  } catch (error) { return internalFailure(error); }
}
