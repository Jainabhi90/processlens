import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { handleDatasetExport } from '../../../src/server/export';
import { analyzeRouteOptimization } from '../../../src/intelligence/optimization';
import { computeReplaySnapshotAtCursor } from '../../../src/intelligence/replay';
import type { CaseInput, CaseResult, Event, SOPStep } from '../../../src/contracts';

const PARTICIPANT_PACK_DIR = process.env.PROCESSLENS_WORKBOOK_DIR ?? path.resolve('tests/fixtures/public');

describe('C26: Offline Operation and Hermetic Local Execution', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('runs complete import, reconstruction, conformance, analytics, and export without external network calls', async () => {
    let externalCallAttempted = false;
    let attemptedUrl = '';

    // Intercept network requests to guarantee hermetic offline execution
    global.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      // Allow relative paths or localhost loops if local test server is queried
      if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1') || url.startsWith('/')) {
        return originalFetch(input, init);
      }
      externalCallAttempted = true;
      attemptedUrl = url;
      throw new Error(`External network egress blocked in offline mode: ${url}`);
    };

    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);
      const filePath = path.join(PARTICIPANT_PACK_DIR, 'PS03_2_Procure_to_Pay.xlsx');
      const fileBytes = readFileSync(filePath);

      // 1. Workbook Import & Database Persistence
      const report = await service.importWorkbook(fileBytes, {
        scenario: 'procurement',
        name: 'Offline Procurement',
      });
      expect(report.status).toBe('ready');

      // 2. Snapshot Retrieval
      const snapshot = await service.getDatasetSnapshot(report.datasetId!);
      expect(snapshot).not.toBeNull();
      expect(snapshot!.snapshot.cases.length).toBe(125);

      // 3. Replay Digital Twin
      const replaySnap = computeReplaySnapshotAtCursor(
        report.datasetId!,
        structuredClone(snapshot!.dataset.events) as Event[],
        structuredClone(snapshot!.dataset.cases) as CaseInput[],
        Date.parse('2026-02-03T12:00:00Z')
      );
      expect(replaySnap).toBeDefined();

      // 4. Intelligence Optimization Evaluation
      const optimization = analyzeRouteOptimization(
        structuredClone(snapshot!.snapshot.cases) as CaseResult[],
        structuredClone(snapshot!.dataset.cases) as CaseInput[],
        structuredClone(snapshot!.dataset.sop) as SOPStep[]
      );
      expect(optimization).toBeDefined();

      // 5. Benchmark Export
      const exportUrl = new URL(`http://localhost/api/v1/datasets/${report.datasetId}/export?format=json`);
      const exportRes = await handleDatasetExport(report.datasetId!, exportUrl, service);
      expect(exportRes.status).toBe(200);

      // Verify zero outbound external calls
      expect(externalCallAttempted).toBe(false);
      expect(attemptedUrl).toBe('');
    } finally {
      db.close();
    }
  });
});
