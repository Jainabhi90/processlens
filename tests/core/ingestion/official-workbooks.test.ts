import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ingestWorkbook } from '../../../src/core/ingestion';
import { validateDataset } from '../../../src/core/validation';
import type { ParseOptions, Scenario } from '../../../src/contracts/handoff';

const PARTICIPANT_PACK_DIR = process.env.PROCESSLENS_WORKBOOK_DIR ?? path.resolve('tests/fixtures/public');

interface ScenarioFixture {
  file: string;
  scenario: Scenario;
  datasetId: string;
  expectedMinCases: number;
  expectedMinEvents: number;
}

const OFFICIAL_SCENARIOS: ScenarioFixture[] = [
  {
    file: 'PS03_1_Client_Delivery.xlsx',
    scenario: 'client-delivery',
    datasetId: 'ds-client-delivery',
    expectedMinCases: 100,
    expectedMinEvents: 1500,
  },
  {
    file: 'PS03_2_Procure_to_Pay.xlsx',
    scenario: 'procurement',
    datasetId: 'ds-procurement',
    expectedMinCases: 100,
    expectedMinEvents: 1500,
  },
  {
    file: 'PS03_3_IT_Incident.xlsx',
    scenario: 'it-incident',
    datasetId: 'ds-it-incident',
    expectedMinCases: 100,
    expectedMinEvents: 1500,
  },
  {
    file: 'PS03_4_Employee_Onboarding.xlsx',
    scenario: 'onboarding',
    datasetId: 'ds-onboarding',
    expectedMinCases: 100,
    expectedMinEvents: 1500,
  },
];

describe('Official Public Workbook Ingestion (T12 & All Four Scenarios)', () => {
  for (const { file, scenario, datasetId, expectedMinCases, expectedMinEvents } of OFFICIAL_SCENARIOS) {
    it(`successfully ingests and validates ${file} without scenario-specific hardcoded values`, async () => {
      const fullPath = path.join(PARTICIPANT_PACK_DIR, file);
      expect(fs.existsSync(fullPath)).toBe(true);

      const fileBuffer = fs.readFileSync(fullPath);
      const options: ParseOptions = {
        datasetId,
        scenario,
        maxUploadBytes: 10 * 1024 * 1024,
        maxEventRows: 50000,
        maxExpandedBytes: 100 * 1024 * 1024,
        maxArchiveEntries: 2000,
      };

      const result = await ingestWorkbook(fileBuffer, options);

      // Report assertions
      expect(result.report.datasetId).toBe(datasetId);
      expect(result.report.status).toBe('ready');
      expect(result.report.issues.filter((i) => i.severity === 'fatal')).toHaveLength(0);

      // Exact count reconciliation invariant: rawEvents = accepted + ignored + quarantined
      const { rawEvents, accepted, ignored, quarantined, cases } = result.report.counts;
      expect(rawEvents).toBe(accepted + ignored + quarantined);
      expect(rawEvents).toBeGreaterThan(expectedMinEvents);
      expect(cases).toBeGreaterThan(expectedMinCases);

      // Dataset assertions
      expect(result.dataset).not.toBeNull();
      const ds = result.dataset!;
      expect(ds.datasetId).toBe(datasetId);
      expect(ds.scenario).toBe(scenario);
      expect(ds.inputHash).toMatch(/^[a-f0-9]{64}$/);
      expect(ds.schemaVersion).toBe('2');

      expect(ds.cases.length).toBe(cases);
      expect(ds.events.length).toBe(accepted);
      expect(ds.employees.length).toBeGreaterThan(0);
      expect(ds.sop.length).toBeGreaterThan(0);
      expect(ds.policies.length).toBeGreaterThan(0);

      // Provenance assertions
      expect(ds.sourceRecords.length).toBeGreaterThan(rawEvents);
      expect(ds.sourceRecords.some((s) => s.sheet === 'Event_Log' && s.row === 2)).toBe(true);

      // Run standalone validation
      const validationIssues = validateDataset(ds);
      expect(validationIssues.filter((i) => i.severity === 'fatal')).toHaveLength(0);
    });
  }
});
