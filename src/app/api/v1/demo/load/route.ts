import { z } from 'zod';
import { getExampleDataset } from '@/server/examples/dataset';
import { boundedJson } from '@/server/cloud-body';
import { ENGINE_VERSION, SCHEMA_VERSION } from '@/contracts';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import { datasetService, StorageUnavailableError } from '@/server/datasets';
import { resolveWorkbookBytes } from '@/server/demo/workbook-provider';
import { failure, internalFailure, isSameOriginRequest, ok } from '@/server/http';

export const runtime = 'nodejs';

const loadSchema = z.object({ sampleId: z.string().trim().min(1).max(100) }).strict();

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return failure(403, 'ORIGIN_MISMATCH', 'Demo workbooks can only be loaded from within this workspace.');
    }

    const parsed = loadSchema.safeParse(await boundedJson(request));
    if (!parsed.success) return failure(400, 'MALFORMED_REQUEST', 'Provide one valid sampleId.');
    const { sampleId } = parsed.data;

    // Special handling for the lightweight built-in sample
    if (sampleId === 'sample-procurement' || sampleId === EXAMPLE_DATASET_ID) {
      const sampleReport = (await getExampleDataset()).metadata.health;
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
