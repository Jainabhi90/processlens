import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';

describe('Dataset Isolation & Scope Boundary (T11)', () => {
  let db: DatabaseSync;
  let service: DatasetService;

  const datasetA: NormalizedDataset = {
    datasetId: 'dataset-alpha',
    inputHash: 'hash-alpha',
    scenario: 'procurement',
    schemaVersion: '2',
    cases: [{ caseId: 'CASE-SHARED-ID', openedAtMs: 1000, status: 'Completed', routeAuthorization: 'Auth-A', priority: 'High', complexity: 'Low', channel: 'Web', site: 'Site-A' }],
    sop: [{ route: 'Route-A', sequence: 1, activity: 'Action-A', control: 'Mandatory' }],
    events: [{ eventId: 'EVT-A1', caseId: 'CASE-SHARED-ID', activity: 'Action-A', lifecycle: 'Start', tsMs: 1100, actorId: 'UserA', department: 'DeptA', system: 'SysA', stepInstance: 'STP-A', sourceRow: 10 }],
    policies: [],
    actors: [],
    issues: [],
    sourceRecords: [],
  };

  const snapshotA: Snapshot = {
    datasetId: 'dataset-alpha',
    inputHash: 'hash-alpha',
    engineVersion: '0.2.0',
    cases: [{
      caseId: 'CASE-SHARED-ID',
      path: ['Action-A'],
      completedPath: ['Action-A'],
      activities: [],
      status: 'Completed',
      elapsedMin: 5,
      elapsedKind: 'final',
      longestWait: null,
      route: 'Route-A',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['EVT-A1'],
      dataQuality: 'complete',
    }],
    findings: [],
  };

  const datasetB: NormalizedDataset = {
    datasetId: 'dataset-beta',
    inputHash: 'hash-beta',
    scenario: 'procurement',
    schemaVersion: '2',
    cases: [{ caseId: 'CASE-SHARED-ID', openedAtMs: 2000, status: 'In progress', routeAuthorization: 'Auth-B', priority: 'Low', complexity: 'High', channel: 'Email', site: 'Site-B' }],
    sop: [{ route: 'Route-B', sequence: 1, activity: 'Action-B', control: 'Required' }],
    events: [{ eventId: 'EVT-B1', caseId: 'CASE-SHARED-ID', activity: 'Action-B', lifecycle: 'Start', tsMs: 2100, actorId: 'UserB', department: 'DeptB', system: 'SysB', stepInstance: 'STP-B', sourceRow: 99 }],
    policies: [],
    actors: [],
    issues: [],
    sourceRecords: [],
  };

  const snapshotB: Snapshot = {
    datasetId: 'dataset-beta',
    inputHash: 'hash-beta',
    engineVersion: '0.2.0',
    cases: [{
      caseId: 'CASE-SHARED-ID',
      path: ['Action-B'],
      completedPath: [],
      activities: [],
      status: 'In progress',
      elapsedMin: 20,
      elapsedKind: 'observed',
      longestWait: null,
      route: 'Route-B',
      flags: ['INCOMPLETE'],
      evidenceIds: ['EVT-B1'],
      dataQuality: 'partial',
    }],
    findings: [],
  };

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
    service = new DatasetService(() => db);
    service.saveDatasetAtomic(datasetA, snapshotA);
    service.saveDatasetAtomic(datasetB, snapshotB);
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('never leaks or cross-contaminates identical case IDs across separate datasets (T11)', async () => {
    // Lookup case detail in Dataset A
    const caseA = await service.getCase('dataset-alpha', 'CASE-SHARED-ID');
    expect(caseA).not.toBeNull();
    expect(caseA?.result.route).toBe('Route-A');
    expect(caseA?.input?.site).toBe('Site-A');
    expect(caseA?.events.length).toBe(1);
    expect(caseA?.events[0].eventId).toBe('EVT-A1');
    expect(caseA?.events[0].sourceRow).toBe(10);

    // Lookup case detail in Dataset B
    const caseB = await service.getCase('dataset-beta', 'CASE-SHARED-ID');
    expect(caseB).not.toBeNull();
    expect(caseB?.result.route).toBe('Route-B');
    expect(caseB?.input?.site).toBe('Site-B');
    expect(caseB?.events.length).toBe(1);
    expect(caseB?.events[0].eventId).toBe('EVT-B1');
    expect(caseB?.events[0].sourceRow).toBe(99);
  });

  it('returns 404 / null for unknown dataset or unknown case ID', async () => {
    const unknownDs = await service.getCase('nonexistent-dataset', 'CASE-SHARED-ID');
    expect(unknownDs).toBeNull();

    const unknownCase = await service.getCase('dataset-alpha', 'NONEXISTENT-CASE');
    expect(unknownCase).toBeNull();
  });
});
