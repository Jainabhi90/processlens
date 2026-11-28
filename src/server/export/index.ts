import { exportQuerySchema } from '../../contracts';
import type { DatasetService, DeepReadonly, BenchmarkExport } from '../../contracts';
import { datasetService } from '../datasets/service';
import type { DatasetSnapshotInput } from '../../core/benchmark';
import { buildBenchmarkExport, serializeBenchmarkCsv } from '../../core/benchmark';
import { failure } from '../http';

export { exportQuerySchema } from '../../contracts';
export type ExportDatasetService = Pick<DatasetService, 'getDatasetSnapshot'>;

/**
 * Handle dataset export request with validated parameters and safe responses.
 */
export async function handleDatasetExport(
  datasetId: string,
  url: URL,
  injectedService?: ExportDatasetService
): Promise<Response> {
  if (!datasetId || typeof datasetId !== 'string' || datasetId.trim() === '') {
    return failure(400, 'INVALID_DATASET_ID', 'A valid dataset ID is required.');
  }

  // Reject path traversal or malformed dataset ID attempts
  if (/[/\\?%*:]/.test(datasetId)) {
    return failure(400, 'MALFORMED_DATASET_ID', 'Dataset ID contains invalid characters.');
  }

  // Check for rejected pagination parameters
  const rawParams: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (key in rawParams) return failure(400, 'INVALID_QUERY_PARAMETERS', 'Repeated query parameters are not supported.');
    rawParams[key] = value;
  }
  if ('page' in rawParams || 'pageSize' in rawParams || 'limit' in rawParams || 'offset' in rawParams) {
    return failure(
      400,
      'PAGINATION_NOT_SUPPORTED',
      'Pagination parameters (page, pageSize) are not supported for export. Exports must contain complete filtered datasets.'
    );
  }

  // Validate format and cohort filter parameters
  const parseResult = exportQuerySchema.safeParse(rawParams);
  if (!parseResult.success) {
    return failure(
      400,
      'INVALID_QUERY_PARAMETERS',
      'Malformed export query parameters. Supported formats: csv, json.',
      parseResult.error.flatten()
    );
  }

  const { format, ...cohortFilter } = parseResult.data;

  const service = injectedService ?? datasetService;

  let snapshot: DeepReadonly<DatasetSnapshotInput> | null = null;
  try {
    snapshot = await service.getDatasetSnapshot(datasetId);
  } catch {
    return failure(500, 'DATASET_FETCH_ERROR', 'Failed to retrieve dataset snapshot.');
  }

  if (!snapshot) {
    return failure(404, 'DATASET_NOT_FOUND', `Dataset '${datasetId}' not found.`);
  }

  // Build deterministic benchmark export
  let benchmarkExport: BenchmarkExport;
  try {
    if (snapshot.metadata.datasetId !== datasetId) throw new Error('Dataset identity mismatch.');
    benchmarkExport = buildBenchmarkExport(snapshot, cohortFilter);
  } catch { return failure(500, 'INVALID_SNAPSHOT', 'Stored snapshot could not be exported.'); }

  // Sanitize filename for Content-Disposition
  const safeFilename = `benchmark-${encodeURIComponent(datasetId)}.${format}`;

  if (format === 'csv') {
    const csvContent = serializeBenchmarkCsv(benchmarkExport);
    return new Response(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Cache-Control': 'no-store',
        'X-Dataset-Id': datasetId,
        'X-Schema-Version': benchmarkExport.metadata.schemaVersion,
        'X-Engine-Version': benchmarkExport.metadata.engineVersion,
      },
    });
  }

  // JSON format
  return new Response(
    JSON.stringify(
      {
        data: benchmarkExport,
        meta: {
          datasetId,
          schemaVersion: benchmarkExport.metadata.schemaVersion,
          engineVersion: benchmarkExport.metadata.engineVersion,
          filter: cohortFilter,
        },
      },
      null,
      2
    ),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Cache-Control': 'no-store',
      },
    }
  );
}
