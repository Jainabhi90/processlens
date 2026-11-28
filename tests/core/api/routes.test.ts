import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { readFileSync } from 'node:fs';
import { GET as getDatasets, POST as postDatasets } from '../../../src/app/api/v1/datasets/route';
import { GET as getDatasetById } from '../../../src/app/api/v1/datasets/[id]/route';
import { GET as getDatasetCases } from '../../../src/app/api/v1/datasets/[id]/cases/route';
import { GET as getDatasetCaseById } from '../../../src/app/api/v1/datasets/[id]/cases/[caseId]/route';

describe('Base REST API Endpoints Contract & Status Codes', () => {
  let db: DatabaseSync;

  beforeAll(() => {
    process.on('unhandledRejection', (reason: unknown) => {
      if (
        reason &&
        typeof reason === 'object' &&
        'code' in reason &&
        (reason as { code: string }).code === 'ERR_INVALID_STATE'
      ) {
        return;
      }
    });
  });


  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('returns 200 with dataset list from GET /api/v1/datasets', async () => {
    const response = await getDatasets();
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('meta');
    expect(body.meta.datasetId).toBeNull();
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('returns 400 for malformed POST /api/v1/datasets (missing file or invalid scenario)', async () => {
    const formData = new FormData();
    formData.append('scenario', ''); // invalid scenario

    const request = new Request('http://localhost:3000/api/v1/datasets', {
      method: 'POST',
      body: formData,
    });

    const response = await postDatasets(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error.code).toBe('MALFORMED_REQUEST');
  });

  it('returns 413 for oversized upload in POST /api/v1/datasets', async () => {
    const oversizedBlob = new Blob([new Uint8Array(11 * 1024 * 1024)], { type: 'application/octet-stream' });
    const formData = new FormData();
    formData.append('scenario', 'procurement');
    formData.append('file', oversizedBlob, 'large.xlsx');

    const request = new Request('http://localhost:3000/api/v1/datasets', {
      method: 'POST',
      body: formData,
    });

    const response = await postDatasets(request);
    expect(response.status).toBe(413);

    const body = await response.json();
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 422 for structurally rejected workbook in POST /api/v1/datasets (T21)', async () => {
    // Non-zip/non-excel invalid payload
    const corruptBlob = new Blob(['Not a valid excel file'], { type: 'application/vnd.ms-excel' });
    const formData = new FormData();
    formData.append('scenario', 'procurement');
    formData.append('file', corruptBlob, 'corrupt.xlsx');

    const request = new Request('http://localhost:3000/api/v1/datasets', {
      method: 'POST',
      body: formData,
    });

    const response = await postDatasets(request);
    expect(response.status).toBe(422);

    const body = await response.json();
    expect(body.error.code).toBe('INVALID_WORKBOOK');
    expect(body.error.details.status).toBe('rejected');
    expect(body.error.details.counts.rawEvents).toBe(0);
  });

  it('returns 201 through actual production handlers', async () => {
    const form = new FormData();
    form.append('scenario', 'procurement');
    form.append('file', new Blob([readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx')]), 'procurement.xlsx');
    const response = await postDatasets(new Request('http://localhost/api/v1/datasets', { method: 'POST', body: form }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.counts).toMatchObject({ cases: 125, accepted: 2022 });
    const stored = await defaultDatasetService.getDatasetSnapshot(body.data.datasetId);
    expect(stored?.conformance).toHaveLength(125);
    expect(stored?.snapshot.cases.some(c => c.flags.includes('MISSING_MANDATORY'))).toBe(true);
  });

  it('returns 404 for unknown dataset in GET /api/v1/datasets/:id', async () => {
    const request = new Request('http://localhost:3000/api/v1/datasets/unknown-id');
    const response = await getDatasetById(request, { params: Promise.resolve({ id: 'unknown-id' }) });
    expect(response.status).toBe(404);

    const body = await response.json();
    expect(body.error.code).toBe('DATASET_NOT_FOUND');
  });

  it('returns 400 for invalid query parameters in GET /api/v1/datasets/:id/cases', async () => {
    // Seed dataset first
    defaultDatasetService.saveDatasetAtomic(
      { datasetId: 'ds-seeded', inputHash: 'seed', scenario: 'procurement', schemaVersion: '2', cases: [], sop: [], events: [], policies: [], employees: [], sourceRecords: [], issues: [] },
      { datasetId: 'ds-seeded', inputHash: 'seed', engineVersion: '0.2.0', cases: [], findings: [] }
    );

    const request = new Request('http://localhost:3000/api/v1/datasets/ds-seeded/cases?pageSize=150'); // Max is 100
    const response = await getDatasetCases(request, { params: Promise.resolve({ id: 'ds-seeded' }) });
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error.code).toBe('INVALID_FILTER');
  });

  it('returns 404 for unknown case in GET /api/v1/datasets/:id/cases/:caseId', async () => {
    defaultDatasetService.saveDatasetAtomic(
      { datasetId: 'ds-seeded', inputHash: 'seed', scenario: 'procurement', schemaVersion: '2', cases: [], sop: [], events: [], policies: [], employees: [], sourceRecords: [], issues: [] },
      { datasetId: 'ds-seeded', inputHash: 'seed', engineVersion: '0.2.0', cases: [], findings: [] }
    );

    const request = new Request('http://localhost:3000/api/v1/datasets/ds-seeded/cases/unknown-case');
    const response = await getDatasetCaseById(request, { params: Promise.resolve({ id: 'ds-seeded', caseId: 'unknown-case' }) });
    expect(response.status).toBe(404);

    const body = await response.json();
    expect(body.error.code).toBe('CASE_NOT_FOUND');
  });
});
