import { serverConfig } from '../../../../server/config';
import { defaultDatasetService, OversizedUploadError } from '../../../../server/datasets';
import { failure, internalFailure, ok } from '../../../../server/http';

export async function GET() {
  try {
    const config = serverConfig();
    const datasets = await defaultDatasetService.listDatasets();
    return ok(
      datasets,
      {
        datasetId: 'global',
        schemaVersion: config.schemaVersion,
        engineVersion: config.engineVersion,
      },
      200
    );
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets:', error);
    }
    return internalFailure();
  }
}

export async function POST(request: Request) {
  try {
    const config = serverConfig();

    const contentLength = request.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > config.maxUploadBytes) {
      return failure(413, 'PAYLOAD_TOO_LARGE', `Upload size exceeds maximum allowed limit of ${config.maxUploadBytes} bytes.`);
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return failure(400, 'MALFORMED_REQUEST', 'Request must be multipart/form-data with file and scenario fields.');
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return failure(400, 'MALFORMED_REQUEST', 'Unable to parse multipart form data.');
    }

    const scenarioRaw = formData.get('scenario');
    if (!scenarioRaw || typeof scenarioRaw !== 'string' || scenarioRaw.trim().length === 0) {
      return failure(400, 'MALFORMED_REQUEST', 'Missing or invalid scenario field.');
    }
    const scenario = scenarioRaw.trim();

    const file = formData.get('file');
    if (!file || !(file instanceof Blob)) {
      return failure(400, 'MALFORMED_REQUEST', 'Missing file payload in form data.');
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    if (fileBuffer.byteLength > config.maxUploadBytes) {
      return failure(413, 'PAYLOAD_TOO_LARGE', `Uploaded file (${fileBuffer.byteLength} bytes) exceeds limit of ${config.maxUploadBytes} bytes.`);
    }

    const fileName = file instanceof File ? file.name : undefined;
    const importResult = await defaultDatasetService.importWorkbook(fileBuffer, {
      scenario,
      fileName,
    });

    if (importResult.status === 'invalid' || !importResult.datasetId) {
      return failure(
        422,
        'INVALID_WORKBOOK',
        'The uploaded workbook failed structural validation or format verification.',
        importResult.issues
      );
    }

    return ok(
      importResult,
      {
        datasetId: importResult.datasetId,
        schemaVersion: config.schemaVersion,
        engineVersion: config.engineVersion,
      },
      201
    );
  } catch (error) {
    if (error instanceof OversizedUploadError) {
      return failure(413, 'PAYLOAD_TOO_LARGE', error.message);
    }

    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in POST /api/v1/datasets:', error);
    }
    return internalFailure();
  }
}
