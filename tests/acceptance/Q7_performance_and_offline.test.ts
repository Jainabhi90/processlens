import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ingestWorkbook } from '../../src/core/ingestion';
import { reconstructLifecycle } from '../../src/core/reconstruction';
import { evaluateConformance } from '../../src/core/compliance';

const PARTICIPANT_PACK_DIR = process.env.PROCESSLENS_WORKBOOK_DIR ?? path.resolve('tests/fixtures/public');

describe('Q7 Product Acceptance: Production Analysis Performance & Offline Operation', () => {
  it('executes end-to-end ingestion, reconstruction, and conformance well under 3000ms per official workbook', async () => {
    const filePath = path.join(PARTICIPANT_PACK_DIR, 'PS03_2_Procure_to_Pay.xlsx');
    const buffer = readFileSync(filePath);

    const start = performance.now();

    // 1. Ingestion
    const ingestResult = await ingestWorkbook(buffer, {
      datasetId: 'perf-procurement',
      scenario: 'procurement',
      maxUploadBytes: 10 * 1024 * 1024,
      maxEventRows: 50000,
      maxExpandedBytes: 100 * 1024 * 1024,
      maxArchiveEntries: 2000,
    });
    expect(ingestResult.report.status).toBe('ready');

    const ds = ingestResult.dataset!;

    // 2. Reconstruction
    const cases = reconstructLifecycle(ds.cases, ds.events);
    expect(cases).toHaveLength(125);

    // 3. Conformance
    const conformance = evaluateConformance({ dataset: ds, cases });
    expect(conformance).toHaveLength(125);

    const totalDurationMs = performance.now() - start;

    // PRD benchmark budget is 3000 ms. Production core engine is expected to finish in under 1500ms.
    expect(totalDurationMs).toBeLessThan(3000);
  });

  it('runs fully offline without external network dependency or unmocked HTTP egress', async () => {
    // Intercept fetch to guarantee zero egress
    const originalFetch = global.fetch;
    let externalCallsCount = 0;

    global.fetch = async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      // Allow relative local endpoint calls if any
      if (url.startsWith('http://localhost') || url.startsWith('/')) {
        return originalFetch(input);
      }
      externalCallsCount++;
      throw new Error(`Unexpected external network call during offline test: ${url}`);
    };

    try {
      const filePath = path.join(PARTICIPANT_PACK_DIR, 'PS03_1_Client_Delivery.xlsx');
      const buffer = readFileSync(filePath);

      const ingestResult = await ingestWorkbook(buffer, {
        datasetId: 'offline-test',
        scenario: 'client-delivery',
        maxUploadBytes: 10 * 1024 * 1024,
        maxEventRows: 50000,
        maxExpandedBytes: 100 * 1024 * 1024,
        maxArchiveEntries: 2000,
      });

      expect(ingestResult.report.status).toBe('ready');
      expect(externalCallsCount).toBe(0);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
