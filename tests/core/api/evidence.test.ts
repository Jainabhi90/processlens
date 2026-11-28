import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';

describe('Source Evidence Resolution & Row Preservation (T20)', () => {
  let db: DatabaseSync;
  let service: DatasetService;

  const dataset: NormalizedDataset = {
    datasetId: 'ds-evidence',
    inputHash: 'evidence-hash',
    scenario: 'procurement',
    schemaVersion: '2',
    cases: [
      { caseId: 'CASE-EVD-1', openedAtMs: 1000, status: 'Completed', routeAuthorization: 'Standard Auth', priority: 'High', complexity: 'Low', channel: 'Web', site: 'HQ' },
    ],
    sop: [
      { route: 'Standard Route', sequence: 1, activity: 'PR Creation', control: 'Mandatory' },
      { route: 'Standard Route', sequence: 2, activity: 'PO Issuance', control: 'Required' },
      { route: 'Special Route', sequence: 1, activity: 'Emergency PO', control: 'Mandatory' },
    ],
    events: [
      { eventId: 'EVT-101', caseId: 'CASE-EVD-1', activity: 'PR Creation', lifecycle: 'Start', tsMs: 1100, actorId: 'User-A', department: 'Supply', system: 'SAP', stepInstance: 'S1', sourceRow: 42 },
      { eventId: 'EVT-102', caseId: 'CASE-EVD-1', activity: 'PR Creation', lifecycle: 'Complete', tsMs: 1200, actorId: 'User-A', department: 'Supply', system: 'SAP', stepInstance: 'S1', sourceRow: 43 },
    ],
    policies: [],
    actors: [],
    sourceRecords: [],
    issues: [{ sheet: 'Events', row: 42, code: 'TIMING_NOTE', message: 'Note', severity: 'warning', caseId: 'CASE-EVD-1', eventIds: ['EVT-101'] }],
  };

  const snapshot: Snapshot = {
    datasetId: 'ds-evidence',
    inputHash: 'evidence-hash',
    engineVersion: '0.2.0',
    cases: [
      {
        caseId: 'CASE-EVD-1',
        path: ['PR Creation'],
        completedPath: ['PR Creation'],
        activities: [{ key: 'S1', name: 'PR Creation', startMs: 1100, endMs: 1200, waitMin: 1, processMin: 1, startEventId: 'EVT-101', endEventId: 'EVT-102', flags: [] }],
        status: 'Completed',
        elapsedMin: 2,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard Route',
        flags: ['STANDARD_PATH'],
        evidenceIds: ['EVT-101', 'EVT-102'],
        dataQuality: 'complete',
      },
    ],
    findings: [],
  };

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
    service = new DatasetService(() => db);
    service.saveDatasetAtomic(dataset, snapshot);
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('resolves source events and preserves exact original source rows (T20)', async () => {
    const detail = await service.getCase('ds-evidence', 'CASE-EVD-1');
    expect(detail).not.toBeNull();

    // Verify source event resolution
    expect(detail?.events.length).toBe(2);
    expect(detail?.events[0].eventId).toBe('EVT-101');
    expect(detail?.events[0].sourceRow).toBe(42);
    expect(detail?.events[1].eventId).toBe('EVT-102');
    expect(detail?.events[1].sourceRow).toBe(43);

    // Verify applicable SOP steps (filtered to case's route)
    expect(detail?.sop.length).toBe(2);
    expect(detail?.sop.map((s) => s.activity)).toEqual(['PR Creation', 'PO Issuance']);

    // Verify relevant issues linked by row reference
    expect(detail?.issues.length).toBe(1);
    expect(detail?.issues[0].row).toBe(42);

    // Verify metadata
    expect((await service.getDatasetSnapshot('ds-evidence'))?.metadata.datasetId).toBe('ds-evidence');
    expect((await service.getDatasetSnapshot('ds-evidence'))?.metadata.engineVersion).toBe('0.2.0');
  });
});
