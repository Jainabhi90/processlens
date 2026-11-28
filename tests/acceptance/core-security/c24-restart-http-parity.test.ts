import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { GET as getDatasets, POST as postDatasets } from '../../../src/app/api/v1/datasets/route';
import { GET as getDatasetById } from '../../../src/app/api/v1/datasets/[id]/route';
import { GET as getDatasetCases } from '../../../src/app/api/v1/datasets/[id]/cases/route';
import { GET as getDatasetCaseById } from '../../../src/app/api/v1/datasets/[id]/cases/[caseId]/route';
import { GET as getDatasetExport } from '../../../src/app/api/v1/datasets/[id]/export/route';
import type { DatasetSnapshot, DatasetMetadata, DeepReadonly } from '../../../src/contracts';

type RouteContext<T> = { params: Promise<T> };
type RouteHandler<T> = (req: Request, context: RouteContext<T>) => Promise<Response> | Response;

const invokeDatasetById = getDatasetById as unknown as RouteHandler<{ id: string }>;
const invokeDatasetCases = getDatasetCases as unknown as RouteHandler<{ id: string }>;
const invokeDatasetCaseById = getDatasetCaseById as unknown as RouteHandler<{ id: string; caseId: string }>;
const invokeDatasetExport = getDatasetExport as unknown as RouteHandler<{ id: string }>;

describe('C24 Acceptance: Process Restart, Dataset Switching & HTTP Endpoint Parity', () => {
  it('preserves complete dataset snapshot, metadata, conformance and cases across database file restart', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'processlens-c24-restart-'));
    const dbPath = join(tempDir, 'processlens-restart.sqlite');

    let dbInstance = createDatabase(dbPath);
    let datasetId1: string;
    let datasetId2: string;
    let snapshot1Before: DeepReadonly<DatasetSnapshot> | null = null;
    let snapshot2Before: DeepReadonly<DatasetSnapshot> | null = null;

    try {
      setDatabase(dbInstance);
      const service = new DatasetService(() => dbInstance);

      // 1. Ingest Dataset 1 (Procure to Pay)
      const p2pFile = readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');
      const import1 = await service.importWorkbook(p2pFile, {
        name: 'Procure to Pay Dataset',
        scenario: 'procurement',
      });
      expect(import1.status).toBe('ready');
      datasetId1 = import1.datasetId!;
      snapshot1Before = await service.getDatasetSnapshot(datasetId1);
      expect(snapshot1Before?.snapshot.cases.length).toBe(125);

      // 2. Ingest Dataset 2 (IT Incident)
      const itFile = readFileSync('tests/fixtures/public/PS03_3_IT_Incident.xlsx');
      const import2 = await service.importWorkbook(itFile, {
        name: 'IT Incident Dataset',
        scenario: 'it-incident',
      });
      expect(import2.status).toBe('ready');
      datasetId2 = import2.datasetId!;
      snapshot2Before = await service.getDatasetSnapshot(datasetId2);
      expect(snapshot2Before?.snapshot.cases.length).toBeGreaterThan(0);

      // Simulate Process / Server Restart: Close DB connection completely
      setDatabase(undefined);
      dbInstance.close();

      // Reopen fresh DB connection pointing to same file path (as on server restart)
      dbInstance = createDatabase(dbPath);
      setDatabase(dbInstance);
      const serviceAfterRestart = new DatasetService(() => dbInstance);

      // Verify dataset 1 snapshot equality after restart
      const snapshot1After = await serviceAfterRestart.getDatasetSnapshot(datasetId1);
      expect(snapshot1After).toEqual(snapshot1Before);
      expect(snapshot1After!.metadata.health).toEqual(import1);
      expect(snapshot1After!.snapshot.cases.length).toBe(125);

      // Verify dataset 2 snapshot equality after restart
      const snapshot2After = await serviceAfterRestart.getDatasetSnapshot(datasetId2);
      expect(snapshot2After).toEqual(snapshot2Before);
      expect(snapshot2After!.metadata.health).toEqual(import2);

      // Verify dataset isolation between the two datasets across restart
      expect(snapshot1After!.dataset.datasetId).toBe(datasetId1);
      expect(snapshot2After!.dataset.datasetId).toBe(datasetId2);
      expect(snapshot1After!.dataset.scenario).toBe('procurement');
      expect(snapshot2After!.dataset.scenario).toBe('it-incident');
      expect(snapshot1After!.dataset.inputHash).not.toBe(snapshot2After!.dataset.inputHash);
      expect(snapshot1After!.dataset.datasetId).not.toBe(snapshot2After!.dataset.datasetId);

      // Verify independent dataset queries return only their own cases
      const cases1 = await serviceAfterRestart.listCases(datasetId1, { page: 1, pageSize: 50 });
      const cases2 = await serviceAfterRestart.listCases(datasetId2, { page: 1, pageSize: 50 });
      expect(cases1?.total).toBe(125);
      expect(cases2?.total).toBe(snapshot2Before?.snapshot.cases.length);
    } finally {
      setDatabase(undefined);
      try {
        dbInstance.close();
      } catch {
        // closed
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('demonstrates HTTP endpoint parity across REST routes, dataset switching, and export', async () => {
    const db = createDatabase(':memory:');
    setDatabase(db);

    try {
      const p2pFile = readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');

      // 1. POST /api/v1/datasets (Multipart Upload)
      const form = new FormData();
      form.append('scenario', 'procurement');
      form.append('file', new Blob([p2pFile]), 'p2p.xlsx');

      const postReq = new Request('http://localhost/api/v1/datasets', {
        method: 'POST',
        body: form,
      });
      const postRes = await postDatasets(postReq);
      expect(postRes.status).toBe(201);
      const postBody = await postRes.json();
      const datasetId: string = postBody.data.datasetId;
      expect(datasetId).toBeDefined();

      // 2. GET /api/v1/datasets (Listing)
      const listRes = await getDatasets();
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.data.some((d: DatasetMetadata) => d.datasetId === datasetId)).toBe(true);

      // 3. GET /api/v1/datasets/[id] (Dataset by ID)
      const getRes = await invokeDatasetById(new Request(`http://localhost/api/v1/datasets/${datasetId}`), {
        params: Promise.resolve({ id: datasetId }),
      });
      expect(getRes.status).toBe(200);
      const getBody = await getRes.json();
      expect(getBody.data.datasetId).toBe(datasetId);
      expect(getBody.data.counts.cases).toBe(125);

      // 4. GET /api/v1/datasets/[id]/cases (Pagination & Parity)
      const casesReq = new Request(`http://localhost/api/v1/datasets/${datasetId}/cases?page=1&pageSize=50`);
      const casesRes = await invokeDatasetCases(casesReq, {
        params: Promise.resolve({ id: datasetId }),
      });
      expect(casesRes.status).toBe(200);
      const casesBody = await casesRes.json();
      expect(casesBody.data.total).toBe(125);
      expect(casesBody.data.rows.length).toBe(50);
      expect(casesBody.data.page).toBe(1);
      expect(casesBody.data.pageSize).toBe(50);

      // 5. GET /api/v1/datasets/[id]/cases/[caseId] (Single Case Detail)
      const targetCaseId = casesBody.data.rows[0].caseId;
      const caseDetailReq = new Request(`http://localhost/api/v1/datasets/${datasetId}/cases/${targetCaseId}`);
      const caseDetailRes = await invokeDatasetCaseById(caseDetailReq, {
        params: Promise.resolve({ id: datasetId, caseId: targetCaseId }),
      });
      expect(caseDetailRes.status).toBe(200);
      const caseDetailBody = await caseDetailRes.json();
      expect(caseDetailBody.data.result.caseId).toBe(targetCaseId);
      expect(caseDetailBody.data.input.caseId).toBe(targetCaseId);
      expect(caseDetailBody.data.events.length).toBeGreaterThan(0);

      // 6. GET /api/v1/datasets/[id]/export (Export JSON & CSV Parity)
      const exportJsonReq = new Request(`http://localhost/api/v1/datasets/${datasetId}/export?format=json`);
      const exportJsonRes = await invokeDatasetExport(exportJsonReq, {
        params: Promise.resolve({ id: datasetId }),
      });
      expect(exportJsonRes.status).toBe(200);
      const exportJsonBody = await exportJsonRes.json();
      expect(exportJsonBody.data.rows.length).toBe(125);

      const exportCsvReq = new Request(`http://localhost/api/v1/datasets/${datasetId}/export?format=csv`);
      const exportCsvRes = await invokeDatasetExport(exportCsvReq, {
        params: Promise.resolve({ id: datasetId }),
      });
      expect(exportCsvRes.status).toBe(200);
      const csvText = await exportCsvRes.text();
      const csvLines = csvText.trim().split('\r\n');
      expect(csvLines.length).toBe(126); // header + 125 rows
    } finally {
      setDatabase(undefined);
      try {
        db.close();
      } catch {
        // closed
      }
    }
  });
});
