import { ENGINE_VERSION, SCHEMA_VERSION } from '@/contracts';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import { datasetService, StorageUnavailableError } from '@/server/datasets';
import { resolveWorkbookBytes } from '@/server/demo/workbook-provider';
import { failure, internalFailure, isSameOriginRequest, ok } from '@/server/http';

export const runtime = 'nodejs';

interface LoadRequestBody {
  sampleId?: unknown;
}

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return failure(403, 'ORIGIN_MISMATCH', 'Demo workbooks can only be loaded from within this workspace.');
    }

    let body: LoadRequestBody;
    try {
      body = (await request.json()) as LoadRequestBody;
    } catch {
      return failure(400, 'MALFORMED_REQUEST', 'Request body must be valid JSON containing sampleId.');
    }

    const { sampleId } = body;
    if (typeof sampleId !== 'string' || sampleId.trim().length === 0) {
      return failure(400, 'MALFORMED_REQUEST', 'Missing or invalid sampleId parameter.');
    }

    // Special handling for the lightweight built-in sample
    if (sampleId === 'sample-procurement' || sampleId === EXAMPLE_DATASET_ID) {
      const sampleReport = {
        datasetId: EXAMPLE_DATASET_ID,
        status: 'ready' as const,
        counts: {
          cases: 12,
          rawEvents: 48,
          accepted: 48,
          ignored: 0,
          quarantined: 0,
        },
        issues: [],
      };
      return ok(
        sampleReport,
        {
          datasetId: EXAMPLE_DATASET_ID,
          schemaVersion: SCHEMA_VERSION,
          engineVersion: ENGINE_VERSION,
        },
        201
      );
    }

    const resolved = await resolveWorkbookBytes(sampleId);
    if (!resolved) {
      return failure(404, 'NOT_FOUND', `Authorized demo sample "${sampleId}" could not be located.`);
    }

    // Execute real production pipeline and persistence
    const report = await datasetService.importWorkbook(resolved.bytes, {
      name: resolved.spec.name,
      scenario: resolved.spec.scenario,
    });

    if (report.status === 'rejected' || !report.datasetId) {
      return failure(422, 'INVALID_WORKBOOK', 'Sample workbook validation failed.', report);
    }

    return ok(
      report,
      {
        datasetId: report.datasetId,
        schemaVersion: SCHEMA_VERSION,
        engineVersion: ENGINE_VERSION,
      },
      201
    );
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return failure(503, 'STORAGE_UNAVAILABLE', error.message);
    }
    return internalFailure(error, 'An unexpected error occurred while loading the demo sample.');
  }
}
