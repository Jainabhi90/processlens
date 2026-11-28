import { z } from 'zod';
import type { DatasetSnapshotInput } from '../../core/benchmark';
import { buildBenchmarkExport, serializeBenchmarkCsv } from '../../core/benchmark';
import { failure } from '../http';

export const exportQuerySchema = z.object({
  format: z.enum(['csv', 'json']).default('json'),
  status: z.string().min(1).max(200).optional(),
  priority: z.string().min(1).max(200).optional(),
  complexity: z.string().min(1).max(200).optional(),
  site: z.string().min(1).max(200).optional(),
  channel: z.string().min(1).max(200).optional(),
  variant: z.string().min(1).max(4096).optional(),
  q: z.string().min(1).max(200).optional(),
}).strict();

export type ExportQueryParams = z.infer<typeof exportQuerySchema>;

export interface ExportDatasetService {
  getDatasetSnapshot(datasetId: string): Promise<DatasetSnapshotInput | null>;
}

// Module-level dataset service holder (pluggable for tests & integration)
let registeredDatasetService: ExportDatasetService | null = null;

export function registerExportDatasetService(service: ExportDatasetService | null): void {
  registeredDatasetService = service;
}

/**
 * Resolve active DatasetService from registration or AG-04 module.
 */
export async function resolveDatasetService(): Promise<ExportDatasetService | null> {
  if (registeredDatasetService) {
    return registeredDatasetService;
  }

  try {
    const mod = await import('@/server/datasets');
    if (
      mod &&
      'datasetService' in mod &&
      mod.datasetService &&
      typeof (mod.datasetService as { getDatasetSnapshot?: unknown }).getDatasetSnapshot === 'function'
    ) {
      return mod.datasetService as ExportDatasetService;
    }
  } catch {
    // Upstream dataset service not ready yet
  }

  return null;
}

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
  const rawParams = Object.fromEntries(url.searchParams.entries());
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

  // Resolve dataset service
  const service = injectedService ?? (await resolveDatasetService());
  if (!service) {
    return failure(
      501,
      'SERVICE_UNAVAILABLE',
      'Dataset service from AG-04 is under development and not yet available.'
    );
  }

  let snapshot: DatasetSnapshotInput | null = null;
  try {
    snapshot = await service.getDatasetSnapshot(datasetId);
  } catch {
    return failure(500, 'DATASET_FETCH_ERROR', 'Failed to retrieve dataset snapshot.');
  }

  if (!snapshot) {
    return failure(404, 'DATASET_NOT_FOUND', `Dataset '${datasetId}' not found.`);
  }

  // Build deterministic benchmark export
  const benchmarkExport = buildBenchmarkExport(snapshot, cohortFilter);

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
