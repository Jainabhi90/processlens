import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createDatabase } from '../../src/server/database';
import { DatasetService } from '../../src/server/datasets/service';
import { handleDatasetExport } from '../../src/server/export';
import { buildBenchmarkExport } from '../../src/core/benchmark';
import { filterCases } from '../../src/server/datasets/filters';
import type { CohortFilter } from '../../src/contracts';

const PARTICIPANT_PACK_DIR = process.env.PROCESSLENS_WORKBOOK_DIR ?? path.resolve('tests/fixtures/public');

describe('Q4 Product Acceptance: Case List and Export Parity Across All Filter Dimensions', () => {
  it('guarantees identical matching cohorts between listCases and export API', async () => {
    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);
      const filePath = path.join(PARTICIPANT_PACK_DIR, 'PS03_2_Procure_to_Pay.xlsx');
      const report = await service.importWorkbook(readFileSync(filePath), {
        scenario: 'procurement',
        name: 'Procurement Parity Dataset',
      });
      const datasetId = report.datasetId!;

      const snapshot = (await service.getDatasetSnapshot(datasetId))!;
      const allCases = snapshot.snapshot.cases;

      // Filter combinations to verify
      const testFilters: (CohortFilter & { description: string })[] = [
        { description: 'Empty filter (all cases)' },
        { description: 'Status Completed', status: 'Completed' },
        { description: 'Status In progress', status: 'In progress' },
        { description: 'Case ID search (q=10)', q: '10' },
        { description: 'Case ID search (q=PO)', q: 'PO' },
        { description: 'Site filter', site: 'Site1' },
        {
          description: 'Variant JSON identity',
          variant: JSON.stringify([
            'Purchase requisition',
            'Request for quotation',
            'Quotation evaluation',
            'Supplier selection',
            'Purchase order creation',
            'PO approval',
            'Goods receipt',
            'Invoice verification',
            'Payment approval',
          ]),
        },
      ];

      for (const filter of testFilters) {
        // 1. Direct predicate matching via filterCases
        const caseMap = new Map(snapshot.dataset.cases.map((c) => [c.caseId, c]));
        const directFiltered = filterCases(allCases, caseMap, { ...filter, page: 1, pageSize: 200 });

        // 2. Service listCases
        const serviceListed = await service.listCases(datasetId, { ...filter, page: 1, pageSize: 200 });
        expect(serviceListed).not.toBeNull();
        expect(serviceListed!.total).toBe(directFiltered.total);
        expect(serviceListed!.rows.map((r) => r.caseId)).toEqual(directFiltered.allMatching.map((r) => r.caseId));

        // 3. Benchmark Export transformation
        const exportedBenchmark = buildBenchmarkExport(snapshot, filter);
        expect(exportedBenchmark.rows.map((r) => r.case_id)).toEqual(directFiltered.allMatching.map((r) => r.caseId));

        // 4. HTTP Export route (JSON format)
        const jsonUrl = new URL(`http://localhost/api/v1/datasets/${datasetId}/export?format=json`);
        if (filter.status) jsonUrl.searchParams.set('status', filter.status);
        if (filter.q) jsonUrl.searchParams.set('q', filter.q);
        if (filter.site) jsonUrl.searchParams.set('site', filter.site);
        if (filter.variant) jsonUrl.searchParams.set('variant', filter.variant);

        const jsonResponse = await handleDatasetExport(datasetId, jsonUrl, service);
        expect(jsonResponse.status).toBe(200);
        const jsonBody = await jsonResponse.json();
        expect(jsonBody.data.rows.map((r: { case_id: string }) => r.case_id)).toEqual(
          directFiltered.allMatching.map((r) => r.caseId)
        );

        // 5. HTTP Export route (CSV format)
        const csvUrl = new URL(`http://localhost/api/v1/datasets/${datasetId}/export?format=csv`);
        if (filter.status) csvUrl.searchParams.set('status', filter.status);
        if (filter.q) csvUrl.searchParams.set('q', filter.q);
        if (filter.site) csvUrl.searchParams.set('site', filter.site);
        if (filter.variant) csvUrl.searchParams.set('variant', filter.variant);

        const csvResponse = await handleDatasetExport(datasetId, csvUrl, service);
        expect(csvResponse.status).toBe(200);
        const csvText = await csvResponse.text();
        const csvLines = csvText.trim().split('\n').slice(1); // skip header
        expect(csvLines.length).toBe(directFiltered.total);
      }
    } finally {
      db.close();
    }
  });

  it('rejects pagination parameters in export API to enforce complete cohort exports', async () => {
    const url = new URL('http://localhost/api/v1/datasets/ds-1/export?format=json&page=1&pageSize=25');
    const response = await handleDatasetExport('ds-1', url);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('PAGINATION_NOT_SUPPORTED');
  });

  it('rejects invalid format in export API', async () => {
    const url = new URL('http://localhost/api/v1/datasets/ds-1/export?format=xml');
    const response = await handleDatasetExport('ds-1', url);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_QUERY_PARAMETERS');
  });
});
