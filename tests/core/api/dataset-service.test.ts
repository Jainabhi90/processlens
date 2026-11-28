import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { getProductionPipeline, setProductionPipeline } from '../../../src/server/datasets/pipeline';

describe('DatasetService Orchestration & Lifecycle', () => {
  let db: DatabaseSync;
  let service: DatasetService;

  const sampleDataset: NormalizedDataset = {
    datasetId: 'ds-test-1',
    inputHash: 'sample-hash-123',
    scenario: 'procurement',
    schemaVersion: '2',
    cases: [
      { caseId: 'C1', openedAtMs: 1000, status: 'Completed', routeAuthorization: 'Auth', priority: 'Normal', complexity: 'Low', channel: 'Web', site: 'HQ' },
      { caseId: 'C2', openedAtMs: 2000, status: 'In progress', routeAuthorization: 'None', priority: 'High', complexity: 'Medium', channel: 'API', site: 'Branch' },
    ],
    sop: [
      { route: 'Standard', sequence: 1, activity: 'Purchase Request', control: 'Mandatory' },
      { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Required' },
    ],
    events: [
      { eventId: 'E1', caseId: 'C1', activity: 'Purchase Request', lifecycle: 'Start', tsMs: 1100, actorId: 'U1', department: 'Proc', system: 'ERP', stepInstance: 'S1', sourceRow: 2 },
      { eventId: 'E2', caseId: 'C1', activity: 'Purchase Request', lifecycle: 'Complete', tsMs: 1200, actorId: 'U1', department: 'Proc', system: 'ERP', stepInstance: 'S1', sourceRow: 3 },
      { eventId: 'E3', caseId: 'C2', activity: 'Purchase Request', lifecycle: 'Start', tsMs: 2100, actorId: 'U2', department: 'Sales', system: 'ERP', stepInstance: 'S2', sourceRow: 4 },
    ],
    policies: [],
    actors: [],
    issues: [],
    sourceRecords: [],
  };

  const sampleSnapshot: Snapshot = {
    datasetId: 'ds-test-1',
    inputHash: 'sample-hash-123',
    engineVersion: '0.1.0',
    cases: [
      {
        caseId: 'C1',
        path: ['Purchase Request'],
        completedPath: ['Purchase Request'],
        activities: [{ key: 'S1', name: 'Purchase Request', startMs: 1100, endMs: 1200, waitMin: 1, processMin: 1, startEventId: 'E1', endEventId: 'E2', flags: [] }],
        status: 'Completed',
        elapsedMin: 2,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: ['STANDARD_PATH'],
        evidenceIds: ['E1', 'E2'],
        dataQuality: 'complete',
      },
      {
        caseId: 'C2',
        path: ['Purchase Request'],
        completedPath: [],
        activities: [{ key: 'S2', name: 'Purchase Request', startMs: 2100, endMs: null, waitMin: 1, processMin: null, startEventId: 'E3', endEventId: null, flags: [] }],
        status: 'In progress',
        elapsedMin: 1,
        elapsedKind: 'observed',
        longestWait: null,
        route: 'Standard',
        flags: ['INCOMPLETE'],
        evidenceIds: ['E3'],
        dataQuality: 'partial',
      },
    ],
    findings: [],
  };

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
    service = new DatasetService(() => db);
  });

  afterEach(() => {
    setProductionPipeline();
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('saves dataset atomically and builds complete metadata with count reconciliation', async () => {
    const meta = service.saveDatasetAtomic(sampleDataset, sampleSnapshot);

    expect(meta.datasetId).toBe('ds-test-1');
    expect(meta.counts.cases).toBe(2);
    expect(meta.counts.events).toBe(3);
    expect(meta.counts.completed).toBe(1);
    expect(meta.counts.inProgress).toBe(1);
    expect(meta.counts.unknown).toBe(0);

    const listed = await service.listDatasets();
    expect(listed.length).toBe(1);
    expect(listed[0].datasetId).toBe('ds-test-1');
  });

  it('re-snapshots when requested engine version changes without modifying immutable input', async () => {
    service.saveDatasetAtomic(sampleDataset, sampleSnapshot);

    // Register a pipeline reconstruction handler for engine 0.2.0
    setProductionPipeline({
      ...getProductionPipeline(),
      reconstructCases: () => [
        {
          caseId: 'C1',
          path: ['Purchase Request (v2)'],
          completedPath: ['Purchase Request (v2)'],
          activities: [],
          status: 'Completed',
          elapsedMin: 1.5,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: ['STANDARD_PATH'],
          evidenceIds: ['E1', 'E2'],
          dataQuality: 'complete',
        },
      ],
    });

    const v2Data = await service.getDatasetSnapshot('ds-test-1', '0.2.0');
    expect(v2Data).not.toBeNull();
    expect(v2Data?.snapshot.engineVersion).toBe('0.2.0');
    expect(v2Data?.snapshot.cases[0].path).toEqual(['Purchase Request (v2)']);

    // Original v1 snapshot remains available
    const v1Data = await service.getDatasetSnapshot('ds-test-1', '0.1.0');
    expect(v1Data?.snapshot.engineVersion).toBe('0.1.0');
    expect(v1Data?.snapshot.cases[0].path).toEqual(['Purchase Request']);
  });

  it('provides shared filtered dataset access for analytics and export consumers', async () => {
    service.saveDatasetAtomic(sampleDataset, sampleSnapshot);

    const filtered = await service.getFilteredDataset('ds-test-1', { status: 'Completed' });
    expect(filtered).not.toBeNull();
    expect(filtered?.cases.length).toBe(1);
    expect(filtered?.cases[0].caseId).toBe('C1');
    expect(filtered?.matchingEvents.length).toBe(2);
  });
});
