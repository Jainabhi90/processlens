import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/server/database';
import { DatasetService } from '../../src/server/datasets/service';
import type { NormalizedDataset, Snapshot } from '../../src/contracts';

function buildMockDataset(datasetId: string, caseIds: string[]): { dataset: NormalizedDataset; snapshot: Snapshot } {
  const dataset: NormalizedDataset = {
    datasetId,
    scenario: 'procurement',
    inputHash: `hash-${datasetId}`,
    schemaVersion: '2',
    cases: caseIds.map((id) => ({
      caseId: id,
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Low',
      channel: 'Web',
      site: 'Site-A',
    })),
    sop: [
      { route: 'Standard', sequence: 1, activity: 'Step A', control: 'Mandatory' },
    ],
    events: caseIds.flatMap((id, idx) => [
      {
        eventId: `ev-${datasetId}-${id}-1`,
        caseId: id,
        activity: 'Step A',
        lifecycle: 'Start',
        tsMs: 2000,
        actorId: 'User1',
        department: 'Ops',
        system: 'ERP',
        stepInstance: '1',
        sourceRow: idx * 2 + 1,
      },
      {
        eventId: `ev-${datasetId}-${id}-2`,
        caseId: id,
        activity: 'Step A',
        lifecycle: 'Complete',
        tsMs: 3000,
        actorId: 'User1',
        department: 'Ops',
        system: 'ERP',
        stepInstance: '1',
        sourceRow: idx * 2 + 2,
      },
    ]),
    employees: [{ actorId: 'User1', department: 'Ops', role: 'Clerk', site: 'Site-A' }],
    policies: [{ rule: 'R1', description: 'Rule 1' }],
    sourceRecords: [],
    issues: [],
  };

  const snapshot: Snapshot = {
    datasetId,
    inputHash: `hash-${datasetId}`,
    engineVersion: '0.2.0',
    cases: caseIds.map((id) => ({
      caseId: id,
      path: ['Step A'],
      completedPath: ['Step A'],
      activities: [
        {
          key: `${id}-1`,
          name: 'Step A',
          startMs: 2000,
          endMs: 3000,
          waitMin: 16.67,
          processMin: 16.67,
          startEventId: `ev-${datasetId}-${id}-1`,
          endEventId: `ev-${datasetId}-${id}-2`,
          flags: [],
        },
      ],
      status: 'Completed',
      elapsedMin: 33.34,
      elapsedKind: 'final',
      longestWait: null,
      route: 'Standard',
      flags: ['STANDARD_PATH'],
      evidenceIds: [`ev-${datasetId}-${id}-1`, `ev-${datasetId}-${id}-2`],
      dataQuality: 'complete',
    })),
    findings: [],
  };

  return { dataset, snapshot };
}

describe('Q2 Product Acceptance: Dataset Switching & Cross-Tenant Case ID Isolation', () => {
  it('strictly isolates overlapping case IDs across multiple concurrent datasets', async () => {
    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);

      // Two distinct datasets sharing identical case IDs (e.g. CASE-100, CASE-200)
      const sharedCaseIds = ['CASE-100', 'CASE-200', 'CASE-300'];
      const dataA = buildMockDataset('DATASET-ALPHA', sharedCaseIds);
      const dataB = buildMockDataset('DATASET-BETA', sharedCaseIds);

      service.saveDatasetAtomic(dataA.dataset, dataA.snapshot);
      service.saveDatasetAtomic(dataB.dataset, dataB.snapshot);

      // Verify dataset listing
      const datasets = await service.listDatasets();
      expect(datasets.map((d) => d.datasetId)).toEqual(expect.arrayContaining(['DATASET-ALPHA', 'DATASET-BETA']));

      // Verify dataset Alpha isolation
      const snapA = await service.getDatasetSnapshot('DATASET-ALPHA');
      expect(snapA).not.toBeNull();
      expect(snapA!.metadata.datasetId).toBe('DATASET-ALPHA');
      expect(snapA!.dataset.events.every((e) => e.eventId.startsWith('ev-DATASET-ALPHA-'))).toBe(true);

      const caseA = await service.getCase('DATASET-ALPHA', 'CASE-100');
      expect(caseA).not.toBeNull();
      expect(caseA!.result.caseId).toBe('CASE-100');
      expect(caseA!.input.caseId).toBe('CASE-100');
      expect(caseA!.events.every((e) => e.eventId.startsWith('ev-DATASET-ALPHA-'))).toBe(true);
      expect(caseA!.events.some((e) => e.eventId.startsWith('ev-DATASET-BETA-'))).toBe(false);

      // Verify dataset Beta isolation
      const snapB = await service.getDatasetSnapshot('DATASET-BETA');
      expect(snapB).not.toBeNull();
      expect(snapB!.metadata.datasetId).toBe('DATASET-BETA');
      expect(snapB!.dataset.events.every((e) => e.eventId.startsWith('ev-DATASET-BETA-'))).toBe(true);

      const caseB = await service.getCase('DATASET-BETA', 'CASE-100');
      expect(caseB).not.toBeNull();
      expect(caseB!.result.caseId).toBe('CASE-100');
      expect(caseB!.input.caseId).toBe('CASE-100');
      expect(caseB!.events.every((e) => e.eventId.startsWith('ev-DATASET-BETA-'))).toBe(true);
      expect(caseB!.events.some((e) => e.eventId.startsWith('ev-DATASET-ALPHA-'))).toBe(false);

      // Verify listCases pagination does not bleed records from the other dataset
      const listA = await service.listCases('DATASET-ALPHA', { page: 1, pageSize: 50 });
      expect(listA!.total).toBe(3);
      expect(listA!.rows.map((r) => r.caseId)).toEqual(sharedCaseIds);

      const listB = await service.listCases('DATASET-BETA', { page: 1, pageSize: 50 });
      expect(listB!.total).toBe(3);
      expect(listB!.rows.map((r) => r.caseId)).toEqual(sharedCaseIds);
    } finally {
      db.close();
    }
  });

  it('returns null for non-existent case in a valid dataset and non-existent dataset', async () => {
    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);
      const dataA = buildMockDataset('DATASET-ALPHA', ['C-1']);
      service.saveDatasetAtomic(dataA.dataset, dataA.snapshot);

      expect(await service.getCase('DATASET-ALPHA', 'NON-EXISTENT')).toBeNull();
      expect(await service.getCase('NON-EXISTENT-DS', 'C-1')).toBeNull();
      expect(await service.getDatasetSnapshot('NON-EXISTENT-DS')).toBeNull();
    } finally {
      db.close();
    }
  });
});
