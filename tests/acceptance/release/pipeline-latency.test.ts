import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import type { Scenario } from '../../../src/contracts';

const PARTICIPANT_PACK_DIR = process.env.PROCESSLENS_WORKBOOK_DIR ?? path.resolve('tests/fixtures/public');

interface ScenarioSpec {
  file: string;
  scenario: Scenario;
  name: string;
  expectedEvents: number;
  expectedCases: number;
}

const OFFICIAL_WORKBOOKS: ScenarioSpec[] = [
  {
    file: 'PS03_1_Client_Delivery.xlsx',
    scenario: 'client-delivery',
    name: 'Client Delivery Pipeline Benchmark',
    expectedEvents: 2006,
    expectedCases: 125,
  },
  {
    file: 'PS03_2_Procure_to_Pay.xlsx',
    scenario: 'procurement',
    name: 'Procure to Pay Pipeline Benchmark',
    expectedEvents: 2022,
    expectedCases: 125,
  },
  {
    file: 'PS03_3_IT_Incident.xlsx',
    scenario: 'it-incident',
    name: 'IT Incident Pipeline Benchmark',
    expectedEvents: 1978,
    expectedCases: 125,
  },
  {
    file: 'PS03_4_Employee_Onboarding.xlsx',
    scenario: 'onboarding',
    name: 'Employee Onboarding Pipeline Benchmark',
    expectedEvents: 1990,
    expectedCases: 125,
  },
];

describe('C25: Actual Production Pipeline Latency (< 3.000s Requirement)', () => {
  for (const item of OFFICIAL_WORKBOOKS) {
    it(`imports, analyzes, reconstructs, evaluates conformance and persists ${item.file} in < 3000ms`, async () => {
      const db = createDatabase(':memory:');
      try {
        const service = new DatasetService(() => db);
        const fullPath = path.join(PARTICIPANT_PACK_DIR, item.file);
        const fileBytes = readFileSync(fullPath);

        const startTime = performance.now();
        const report = await service.importWorkbook(fileBytes, {
          scenario: item.scenario,
          name: item.name,
        });
        const durationMs = performance.now() - startTime;

        console.log(
          `[LATENCY_MEASUREMENT] ${item.file}: ${durationMs.toFixed(2)} ms ` +
          `(${report.counts.cases} cases, ${report.counts.rawEvents} events)`
        );

        // Functional correctness invariants
        expect(report.status).toBe('ready');
        expect(report.counts.rawEvents).toBe(item.expectedEvents);
        expect(report.counts.accepted).toBe(item.expectedEvents);
        expect(report.counts.cases).toBe(item.expectedCases);

        const snapshot = await service.getDatasetSnapshot(report.datasetId!);
        expect(snapshot).not.toBeNull();
        expect(snapshot!.snapshot.cases.length).toBe(item.expectedCases);

        // Latency budget check: PRD requirement is 3000ms
        expect(durationMs).toBeLessThan(3000);
      } finally {
        db.close();
      }
    });
  }
});
