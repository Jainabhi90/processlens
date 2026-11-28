import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { POST as postDatasets, GET as getDatasets } from '../../../src/app/api/v1/datasets/route';
import { GET as getDatasetById } from '../../../src/app/api/v1/datasets/[id]/route';
import { GET as getDatasetCases } from '../../../src/app/api/v1/datasets/[id]/cases/route';
import { GET as getDatasetCaseById } from '../../../src/app/api/v1/datasets/[id]/cases/[caseId]/route';
import { handleDatasetExport } from '../../../src/server/export';
import {
  OFFICIAL_WORKBOOK_EXPECTATIONS,
  UNSEEN_WORKBOOK_EXPECTATION,
  buildUnseenWorkbookFixture,
} from '../fixtures/ag03';

const PUBLIC_WORKBOOKS_DIR = path.resolve('tests/fixtures/public');

describe('C23 Product Acceptance: Official Workbooks & Unseen Intake via Production HTTP and SQLite', () => {
  let tempDir: string;
  let dbPath: string;
  let db: DatabaseSync;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), 'processlens-c23-http-'));
    dbPath = path.join(tempDir, 'processlens.sqlite');
    db = createDatabase(dbPath);
    setDatabase(db);
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Official Public Workbooks Acceptance', () => {
    for (const ref of OFFICIAL_WORKBOOK_EXPECTATIONS) {
      it(`imports and verifies ${ref.filename} (${ref.scenario}) via real multipart HTTP POST and SQLite persistence`, async () => {
        const fileBytes = readFileSync(path.join(PUBLIC_WORKBOOKS_DIR, ref.filename));

        // 1. Production HTTP POST /api/v1/datasets with multipart FormData
        const formData = new FormData();
        formData.append('scenario', ref.scenario);
        formData.append('file', new Blob([fileBytes]), ref.filename);

        const uploadReq = new Request('http://localhost:3000/api/v1/datasets', {
          method: 'POST',
          body: formData,
        });

        const uploadRes = await postDatasets(uploadReq);
        expect(uploadRes.status).toBe(201);

        const uploadBody = await uploadRes.json();
        expect(uploadBody).toHaveProperty('data');
        expect(uploadBody).toHaveProperty('meta');
        const datasetId = uploadBody.meta.datasetId;
        expect(datasetId).toBeDefined();

        // Validate upload response report counts
        expect(uploadBody.data.status).toBe('ready');
        expect(uploadBody.data.counts).toEqual({
          cases: ref.expectedCases,
          rawEvents: ref.expectedEvents,
          accepted: ref.expectedEvents,
          ignored: 0,
          quarantined: 0,
        });

        // 2. Production HTTP GET /api/v1/datasets (listing)
        const listRes = await getDatasets();
        expect(listRes.status).toBe(200);
        const listBody = await listRes.json();
        const listedEntry = listBody.data.find((d: { datasetId: string }) => d.datasetId === datasetId);
        expect(listedEntry).toBeDefined();
        expect(listedEntry.counts.cases).toBe(ref.expectedCases);
        expect(listedEntry.counts.events).toBe(ref.expectedEvents);

        // 3. Production HTTP GET /api/v1/datasets/:id
        const getRes = await getDatasetById(new Request(`http://localhost:3000/api/v1/datasets/${datasetId}`), {
          params: Promise.resolve({ id: datasetId }),
        });
        expect(getRes.status).toBe(200);
        const getBody = await getRes.json();
        expect(getBody.data.datasetId).toBe(datasetId);

        // 4. Direct SQLite verification via DatasetService
        const service = new DatasetService(() => db);
        const snapshot = await service.getDatasetSnapshot(datasetId);
        expect(snapshot).not.toBeNull();
        expect(snapshot!.metadata.datasetId).toBe(datasetId);

        const cases = snapshot!.snapshot.cases;
        expect(cases).toHaveLength(ref.expectedCases);

        // Verify activity lifecycle pairs
        const totalPairs = cases.reduce(
          (sum, c) => sum + c.activities.filter((a) => a.startMs !== null && a.endMs !== null).length,
          0
        );
        expect(totalPairs).toBe(ref.expectedPairs);

        // Verify completed cases
        const completedCases = cases.filter((c) => c.status === 'Completed');
        expect(completedCases).toHaveLength(ref.expectedCompleted);

        // Verify distinct observed paths
        const distinctPaths = new Set(cases.map((c) => JSON.stringify(c.path)));
        expect(distinctPaths.size).toBe(ref.expectedDistinctPaths);

        // Verify conformance gaps & approved alternatives
        const missingMandatory = cases.filter((c) => c.flags.includes('MISSING_MANDATORY'));
        expect(missingMandatory).toHaveLength(ref.expectedMandatoryGaps);

        const approvedAlternatives = cases.filter((c) => c.flags.includes('APPROVED_ALTERNATIVE'));
        expect(approvedAlternatives).toHaveLength(ref.expectedApprovedAlternatives);

        // Verify median elapsed duration on completed cases
        const elapsedSorted = completedCases.map((c) => c.elapsedMin!).sort((a, b) => a - b);
        const calculatedMedian = elapsedSorted[Math.floor(elapsedSorted.length / 2)];
        expect(calculatedMedian).toBe(ref.expectedMedianElapsedMin);

        // 5. Procurement-specific diagnostic check
        if (ref.scenario === 'procurement' && ref.paymentApprovalInstanceCount) {
          const paymentApprovals = cases
            .flatMap((c) => c.activities)
            .filter((a) => a.name === 'Payment approval')
            .map((a) => a.waitMin!);
          expect(paymentApprovals).toHaveLength(ref.paymentApprovalInstanceCount);
          const meanWait = paymentApprovals.reduce((a, b) => a + b, 0) / paymentApprovals.length;
          expect(meanWait).toBeCloseTo(ref.paymentApprovalMeanWaitMin!, 2);
        }

        // 6. Production HTTP Case Filtering & Export Parity
        // Query completed cohort via GET /api/v1/datasets/:id/cases?status=Completed
        const casesFilterReq = new Request(
          `http://localhost:3000/api/v1/datasets/${datasetId}/cases?status=Completed&pageSize=100`
        );
        const casesFilterRes = await getDatasetCases(casesFilterReq, {
          params: Promise.resolve({ id: datasetId }),
        });
        expect(casesFilterRes.status).toBe(200);
        const casesFilterBody = await casesFilterRes.json();
        expect(casesFilterBody.data.total).toBe(ref.expectedCompleted);

        // Export completed cohort via handleDatasetExport (JSON)
        const exportUrl = new URL(`http://localhost:3000/api/v1/datasets/${datasetId}/export?format=json&status=Completed`);
        const exportRes = await handleDatasetExport(datasetId, exportUrl, service);
        expect(exportRes.status).toBe(200);
        const exportBody = await exportRes.json();
        expect(exportBody.data.rows).toHaveLength(ref.expectedCompleted);

        // Check first 100 case IDs match pagination order
        const pagedCaseIds = casesFilterBody.data.rows.map((r: { caseId: string }) => r.caseId);
        const exportedCaseIds = exportBody.data.rows.slice(0, 100).map((r: { case_id: string }) => r.case_id);
        expect(pagedCaseIds).toEqual(exportedCaseIds);
      });
    }
  });

  describe('Independently Calculated Unseen Workbook Acceptance', () => {
    it('executes unseen workbook through production HTTP upload, SQLite persistence, conformance, and evidence isolation', async () => {
      const unseenBytes = await buildUnseenWorkbookFixture();
      const ref = UNSEEN_WORKBOOK_EXPECTATION;

      // 1. Production HTTP POST /api/v1/datasets
      const formData = new FormData();
      formData.append('scenario', ref.scenario);
      formData.append('file', new Blob([Buffer.from(unseenBytes)]), 'unseen_archive.xlsx');

      const uploadReq = new Request('http://localhost:3000/api/v1/datasets', {
        method: 'POST',
        body: formData,
      });

      const uploadRes = await postDatasets(uploadReq);
      expect(uploadRes.status).toBe(201);

      const uploadBody = await uploadRes.json();
      const datasetId = uploadBody.meta.datasetId;
      expect(datasetId).toBeDefined();

      expect(uploadBody.data.counts).toEqual({
        cases: ref.expectedCases,
        rawEvents: ref.expectedEvents,
        accepted: ref.expectedEvents,
        ignored: 0,
        quarantined: 0,
      });

      // 2. Query individual cases via Production HTTP GET /api/v1/datasets/:id/cases/:caseId
      for (const expectedCase of ref.cases) {
        const caseReq = new Request(
          `http://localhost:3000/api/v1/datasets/${datasetId}/cases/${encodeURIComponent(expectedCase.caseId)}`
        );
        const caseRes = await getDatasetCaseById(caseReq, {
          params: Promise.resolve({ id: datasetId, caseId: expectedCase.caseId }),
        });
        expect(caseRes.status).toBe(200);

        const caseBody = await caseRes.json();
        const detail = caseBody.data;

        // Verify status and input identity
        expect(detail.result.caseId).toBe(expectedCase.caseId);
        expect(detail.input.caseId).toBe(expectedCase.caseId);
        expect(detail.result.status).toBe(expectedCase.expectedStatus);

        // Verify timings and kinds
        expect(detail.result.elapsedMin).toBe(expectedCase.expectedElapsedMin);
        expect(detail.result.elapsedKind).toBe(expectedCase.expectedElapsedKind);

        // Verify longest waiting activity
        if (expectedCase.expectedLongestWaitMin !== null) {
          expect(detail.result.longestWait).not.toBeNull();
          expect(detail.result.longestWait.minutes).toBe(expectedCase.expectedLongestWaitMin);
          expect(detail.result.longestWait.activity).toBe(expectedCase.expectedLongestWaitActivity);
        }

        // Verify conformance flags
        for (const flag of expectedCase.expectedFlags) {
          expect(detail.result.flags).toContain(flag);
        }
        for (const notFlag of expectedCase.excludedFlags) {
          expect(detail.result.flags).not.toContain(notFlag);
        }

        // Verify isolated case events and evidence
        expect(detail.events).toHaveLength(expectedCase.expectedEventCount);
        expect(detail.events.every((e: { caseId: string }) => e.caseId === expectedCase.caseId)).toBe(true);
        expect(detail.result.activities).toHaveLength(expectedCase.expectedActivityCount);
      }

      // 3. Export verification (CSV & JSON)
      const service = new DatasetService(() => db);

      // JSON export
      const jsonUrl = new URL(`http://localhost:3000/api/v1/datasets/${datasetId}/export?format=json`);
      const jsonExportRes = await handleDatasetExport(datasetId, jsonUrl, service);
      expect(jsonExportRes.status).toBe(200);
      const jsonExportBody = await jsonExportRes.json();
      expect(jsonExportBody.data.rows).toHaveLength(ref.expectedCases);

      // CSV export with formula injection escaping check for case "-123"
      const csvUrl = new URL(`http://localhost:3000/api/v1/datasets/${datasetId}/export?format=csv`);
      const csvExportRes = await handleDatasetExport(datasetId, csvUrl, service);
      expect(csvExportRes.status).toBe(200);
      const csvText = await csvExportRes.text();

      // Case -123 must be prefixed with single quote to prevent spreadsheet formula injection
      expect(csvText).toContain("'-123");
    });
  });
});
