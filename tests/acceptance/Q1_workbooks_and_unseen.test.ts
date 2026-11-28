import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createDatabase } from '../../src/server/database';
import { DatasetService } from '../../src/server/datasets/service';
import { ingestWorkbook } from '../../src/core/ingestion';
import { reconstructLifecycle } from '../../src/core/reconstruction';
import { evaluateConformance } from '../../src/core/compliance';
import { buildBenchmarkExport, serializeBenchmarkCsv } from '../../src/core/benchmark';
import { unseenWorkbook } from '../helpers/unseen-workbook';
import type { Scenario } from '../../src/contracts';

const PARTICIPANT_PACK_DIR = process.env.PROCESSLENS_WORKBOOK_DIR ?? path.resolve('tests/fixtures/public');

interface OfficialReference {
  scenario: Scenario;
  filename: string;
  expectedEvents: number;
  expectedPairs: number;
  expectedCompleted: number;
  expectedDistinctPaths: number;
  expectedMandatoryGaps: number;
  expectedApprovedAlternatives: number;
  expectedMedianElapsedMin: number;
}

const OFFICIAL_REFERENCES: OfficialReference[] = [
  {
    scenario: 'client-delivery',
    filename: 'PS03_1_Client_Delivery.xlsx',
    expectedEvents: 2006,
    expectedPairs: 1003,
    expectedCompleted: 119,
    expectedDistinctPaths: 9,
    expectedMandatoryGaps: 16,
    expectedApprovedAlternatives: 11,
    expectedMedianElapsedMin: 1127,
  },
  {
    scenario: 'procurement',
    filename: 'PS03_2_Procure_to_Pay.xlsx',
    expectedEvents: 2022,
    expectedPairs: 1011,
    expectedCompleted: 119,
    expectedDistinctPaths: 9,
    expectedMandatoryGaps: 13,
    expectedApprovedAlternatives: 13,
    expectedMedianElapsedMin: 1073,
  },
  {
    scenario: 'it-incident',
    filename: 'PS03_3_IT_Incident.xlsx',
    expectedEvents: 1978,
    expectedPairs: 989,
    expectedCompleted: 121,
    expectedDistinctPaths: 8,
    expectedMandatoryGaps: 22,
    expectedApprovedAlternatives: 16,
    expectedMedianElapsedMin: 1060,
  },
  {
    scenario: 'onboarding',
    filename: 'PS03_4_Employee_Onboarding.xlsx',
    expectedEvents: 1990,
    expectedPairs: 995,
    expectedCompleted: 119,
    expectedDistinctPaths: 9,
    expectedMandatoryGaps: 16,
    expectedApprovedAlternatives: 13,
    expectedMedianElapsedMin: 1191,
  },
];

describe('Q1 Product Acceptance: Official Workbooks & Unseen Data Integrity', () => {
  for (const ref of OFFICIAL_REFERENCES) {
    it(`exercises production pipeline on official workbook ${ref.filename}`, async () => {
      const filePath = path.join(PARTICIPANT_PACK_DIR, ref.filename);
      const buffer = readFileSync(filePath);

      // 1. Direct production ingestion
      const ingestResult = await ingestWorkbook(buffer, {
        datasetId: `ds-${ref.scenario}`,
        scenario: ref.scenario,
        maxUploadBytes: 10 * 1024 * 1024,
        maxEventRows: 50000,
        maxExpandedBytes: 100 * 1024 * 1024,
        maxArchiveEntries: 2000,
      });

      expect(ingestResult.report.status).toBe('ready');
      expect(ingestResult.report.counts.rawEvents).toBe(ref.expectedEvents);
      expect(ingestResult.report.counts.accepted).toBe(ref.expectedEvents);
      expect(ingestResult.report.counts.cases).toBe(125);
      expect(ingestResult.dataset).not.toBeNull();

      const ds = ingestResult.dataset!;

      // 2. Direct production reconstruction & conformance
      const cases = reconstructLifecycle(ds.cases, ds.events);
      expect(cases).toHaveLength(125);
      const conformance = evaluateConformance({ dataset: ds, cases });
      expect(conformance).toHaveLength(125);

      // Activity pairs
      const totalPairs = cases.reduce(
        (sum, c) => sum + c.activities.filter((a) => a.startMs !== null && a.endMs !== null).length,
        0
      );
      expect(totalPairs).toBe(ref.expectedPairs);

      // Completed cases
      const completedCases = cases.filter((c) => c.status === 'Completed');
      expect(completedCases).toHaveLength(ref.expectedCompleted);

      // Distinct paths
      const distinctPaths = new Set(cases.map((c) => JSON.stringify(c.path)));
      expect(distinctPaths.size).toBe(ref.expectedDistinctPaths);

      // Compliance gaps & alternatives evaluated from conformance
      const missingMandatory = conformance.filter((c) => c.flags.includes('MISSING_MANDATORY'));
      expect(missingMandatory).toHaveLength(ref.expectedMandatoryGaps);

      const approvedAlternatives = conformance.filter((c) => c.flags.includes('APPROVED_ALTERNATIVE'));
      expect(approvedAlternatives).toHaveLength(ref.expectedApprovedAlternatives);

      // Median calculation on completed cases
      const elapsedSorted = completedCases.map((c) => c.elapsedMin!).sort((a, b) => a - b);
      const median = elapsedSorted[Math.floor(elapsedSorted.length / 2)];
      expect(median).toBe(ref.expectedMedianElapsedMin);

      // Procurement diagnostic specific check
      if (ref.scenario === 'procurement') {
        const paymentApprovals = cases
          .flatMap((c) => c.activities)
          .filter((a) => a.name === 'Payment approval')
          .map((a) => a.waitMin!);
        expect(paymentApprovals).toHaveLength(137);
        const meanWait = paymentApprovals.reduce((a, b) => a + b, 0) / paymentApprovals.length;
        expect(meanWait).toBeCloseTo(177.416, 2);
      }
    });
  }

  it('runs independently calculated unseen synthetic workbook through full production ingestion and export', async () => {
    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);
      const rawWorkbook = await unseenWorkbook();

      const importReport = await service.importWorkbook(rawWorkbook, {
        name: 'Unseen Archive Intake',
        scenario: 'it-incident',
      });

      expect(importReport.status).toBe('ready');
      expect(importReport.counts).toEqual({
        cases: 4,
        rawEvents: 17,
        accepted: 17,
        ignored: 0,
        quarantined: 0,
      });

      const snapshot = await service.getDatasetSnapshot(importReport.datasetId!);
      expect(snapshot).not.toBeNull();

      const benchmark = buildBenchmarkExport(snapshot!, {});
      expect(benchmark.rows).toHaveLength(4);

      // Case -123: formula-leading negative numeric string
      const c123 = benchmark.rows.find((r) => r.case_id === '-123')!;
      expect(c123.elapsed_min).toBe(90);
      expect(c123.longest_wait_min).toBe(30);
      expect(c123.longest_wait_activity).toBe('Seal archive');
      expect(String(c123.longest_wait_step)).toBe('3');
      expect(c123.deviation_flags).toContain('STANDARD_PATH');
      expect(c123.data_quality).toBe('complete');

      // ARCH-GAP: missing mandatory Seal archive
      const cGap = benchmark.rows.find((r) => r.case_id === 'ARCH-GAP')!;
      expect(cGap.deviation_flags).toContain('MISSING_MANDATORY');

      // ARCH-ALT: approved alternative route
      const cAlt = benchmark.rows.find((r) => r.case_id === 'ARCH-ALT')!;
      expect(cAlt.deviation_flags).toContain('APPROVED_ALTERNATIVE');

      // ARCH-OPEN: in-progress case without completion
      const cOpen = benchmark.rows.find((r) => r.case_id === 'ARCH-OPEN')!;
      expect(cOpen.elapsed_kind).toBe('unknown');
      expect(cOpen.elapsed_min).toBeNull();
      expect(cOpen.deviation_flags).not.toContain('MISSING_MANDATORY');

      // CSV safety
      const csv = serializeBenchmarkCsv(benchmark);
      expect(csv).toContain("'-123");
    } finally {
      db.close();
    }
  });
});
