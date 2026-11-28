import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { DatasetService, defaultDatasetService } from '../../../src/server/datasets/service';
import { getProductionPipeline, setProductionPipeline } from '../../../src/server/datasets/pipeline';
import { insertSnapshotRecord } from '../../../src/server/datasets/storage';
import { GET as getProcessRoute } from '../../../src/app/api/v1/datasets/[id]/process/route';
import { GET as getAnalyticsRoute } from '../../../src/app/api/v1/datasets/[id]/analytics/route';
import { NextRequest } from 'next/server';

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
    policies: [], employees: [], sourceRecords: [],
    issues: [],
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

  const datasetA: NormalizedDataset = {
    datasetId: 'ds-alpha',
    inputHash: 'hash-alpha',
    scenario: 'procurement',
    schemaVersion: '2',
    cases: [
      {
        caseId: 'CASE-SHARED-ID',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Auth-Alpha',
        priority: 'High',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site-Alpha',
      },
    ],
    sop: [
      { route: 'Standard-Alpha', sequence: 1, activity: 'Approval-A', control: 'Mandatory' },
    ],
    events: [
      {
        eventId: 'EVT-A1',
        caseId: 'CASE-SHARED-ID',
        activity: 'Approval-A',
        lifecycle: 'Start',
        tsMs: 1100,
        actorId: 'UserA',
        department: 'DeptA',
        system: 'SysA',
        stepInstance: 'STP-A1',
        sourceRow: 1,
      },
      {
        eventId: 'EVT-A2',
        caseId: 'CASE-SHARED-ID',
        activity: 'Approval-A',
        lifecycle: 'Complete',
        tsMs: 1500,
        actorId: 'UserA',
        department: 'DeptA',
        system: 'SysA',
        stepInstance: 'STP-A1',
        sourceRow: 2,
      },
    ],
    policies: [],
    employees: [],
    sourceRecords: [],
    issues: [],
  };

  const snapshotA: Snapshot = {
    datasetId: 'ds-alpha',
    inputHash: 'hash-alpha',
    engineVersion: '0.2.0',
    cases: [
      {
        caseId: 'CASE-SHARED-ID',
        path: ['Approval-A'],
        completedPath: ['Approval-A'],
        activities: [
          {
            key: 'STP-A1',
            name: 'Approval-A',
            startMs: 1100,
            endMs: 1500,
            waitMin: 1,
            processMin: 2,
            startEventId: 'EVT-A1',
            endEventId: 'EVT-A2',
            flags: [],
          },
        ],
        status: 'Completed',
        elapsedMin: 3,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard-Alpha',
        flags: [],
        evidenceIds: ['EVT-A1', 'EVT-A2'],
        dataQuality: 'complete',
      },
    ],
    findings: [],
  };

  const datasetB: NormalizedDataset = {
    datasetId: 'ds-beta',
    inputHash: 'hash-beta',
    scenario: 'client-delivery',
    schemaVersion: '2',
    cases: [
      {
        caseId: 'CASE-SHARED-ID',
        openedAtMs: 2000,
        status: 'In progress',
        routeAuthorization: 'Auth-Beta',
        priority: 'Low',
        complexity: 'High',
        channel: 'Email',
        site: 'Site-Beta',
      },
    ],
    sop: [
      { route: 'Express-Beta', sequence: 1, activity: 'Dispatch-B', control: 'Required' },
    ],
    events: [
      {
        eventId: 'EVT-B1',
        caseId: 'CASE-SHARED-ID',
        activity: 'Dispatch-B',
        lifecycle: 'Start',
        tsMs: 2100,
        actorId: 'UserB',
        department: 'DeptB',
        system: 'SysB',
        stepInstance: 'STP-B1',
        sourceRow: 5,
      },
    ],
    policies: [],
    employees: [],
    sourceRecords: [],
    issues: [],
  };

  const snapshotB: Snapshot = {
    datasetId: 'ds-beta',
    inputHash: 'hash-beta',
    engineVersion: '0.2.0',
    cases: [
      {
        caseId: 'CASE-SHARED-ID',
        path: ['Dispatch-B'],
        completedPath: [],
        activities: [
          {
            key: 'STP-B1',
            name: 'Dispatch-B',
            startMs: 2100,
            endMs: null,
            waitMin: 5,
            processMin: null,
            startEventId: 'EVT-B1',
            endEventId: null,
            flags: [],
          },
        ],
        status: 'In progress',
        elapsedMin: 10,
        elapsedKind: 'observed',
        longestWait: null,
        route: 'Express-Beta',
        flags: ['INCOMPLETE'],
        evidenceIds: ['EVT-B1'],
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

  // Requirement 1: Two datasets with overlapping case IDs
  it('1. isolates two datasets with overlapping case IDs without data leakage', async () => {
    service.saveDatasetAtomic(datasetA, snapshotA);
    service.saveDatasetAtomic(datasetB, snapshotB);

    // Case lookup in Dataset A
    const detailA = await service.getCase('ds-alpha', 'CASE-SHARED-ID');
    expect(detailA).not.toBeNull();
    expect(detailA?.result.route).toBe('Standard-Alpha');
    expect(detailA?.result.status).toBe('Completed');
    expect(detailA?.input?.site).toBe('Site-Alpha');
    expect(detailA?.events[0].eventId).toBe('EVT-A1');

    // Case lookup in Dataset B
    const detailB = await service.getCase('ds-beta', 'CASE-SHARED-ID');
    expect(detailB).not.toBeNull();
    expect(detailB?.result.route).toBe('Express-Beta');
    expect(detailB?.result.status).toBe('In progress');
    expect(detailB?.input?.site).toBe('Site-Beta');
    expect(detailB?.events[0].eventId).toBe('EVT-B1');

    // Filtered dataset isolation
    const filteredA = await service.getFilteredDataset('ds-alpha', {});
    expect(filteredA?.cases.length).toBe(1);
    expect(filteredA?.cases[0].route).toBe('Standard-Alpha');

    const filteredB = await service.getFilteredDataset('ds-beta', {});
    expect(filteredB?.cases.length).toBe(1);
    expect(filteredB?.cases[0].route).toBe('Express-Beta');
  });

  // Requirement 8: datasetId metadata handling
  it('8. strictly returns frozen response metadata using datasetId (not id) in API routes and DatasetService', async () => {
    service.saveDatasetAtomic(datasetA, snapshotA);

    // Test DatasetService metadata
    const snapData = await service.getDatasetSnapshot('ds-alpha');
    expect(snapData).not.toBeNull();
    expect(snapData?.metadata.datasetId).toBe('ds-alpha');
    expect(snapData?.metadata.schemaVersion).toBe('2');
    expect(snapData?.metadata.engineVersion).toBe('0.2.0');
    expect('datasetId' in (snapData?.metadata ?? {})).toBe(true);

    // Test Process route response metadata
    const processReq = new NextRequest('http://localhost:3000/api/v1/datasets/ds-alpha/process');
    const processRes = await getProcessRoute(processReq, { params: Promise.resolve({ id: 'ds-alpha' }) });
    expect(processRes.status).toBe(200);
    const processJson = await processRes.json();
    expect(processJson.meta).toBeDefined();
    expect(processJson.meta.datasetId).toBe('ds-alpha');
    expect(processJson.meta.schemaVersion).toBe('2');
    expect(processJson.meta.engineVersion).toBe('0.2.0');
    expect(processJson.meta.id).toBeUndefined();

    // Test Analytics route response metadata
    const analyticsReq = new NextRequest('http://localhost:3000/api/v1/datasets/ds-alpha/analytics');
    const analyticsRes = await getAnalyticsRoute(analyticsReq, { params: Promise.resolve({ id: 'ds-alpha' }) });
    expect(analyticsRes.status).toBe(200);
    const analyticsJson = await analyticsRes.json();
    expect(analyticsJson.meta).toBeDefined();
    expect(analyticsJson.meta.datasetId).toBe('ds-alpha');
    expect(analyticsJson.meta.schemaVersion).toBe('2');
    expect(analyticsJson.meta.engineVersion).toBe('0.2.0');
    expect(analyticsJson.meta.id).toBeUndefined();
  });

  // Requirement 9: canonical engine-version snapshot selection
  it('9. selects canonical engine-version snapshot (0.2.0) even when another version has a newer computed timestamp', async () => {
    // Save dataset with canonical snapshot (0.2.0) computed at time 1000
    service.saveDatasetAtomic(datasetA, {
      ...snapshotA,
      engineVersion: '0.2.0',
      cases: [
        {
          ...snapshotA.cases[0],
          path: ['Canonical-0.2.0-Path'],
        },
      ],
    });

    // Manually insert an older/alternative engine snapshot (0.1.0) with a NEWER computed_at timestamp (9999)
    insertSnapshotRecord(db, {
      dataset_id: 'ds-alpha',
      engine_version: '0.1.0',
      result_json: JSON.stringify({
        ...snapshotA,
        engineVersion: '0.1.0',
        cases: [
          {
            ...snapshotA.cases[0],
            path: ['Legacy-0.1.0-Path'],
          },
        ],
      }),
      conformance_json: '[]',
      computed_at: 9999, // Newer timestamp
    });

    // Calling getDatasetSnapshot should select the canonical '0.2.0' snapshot, NOT the newer '0.1.0' snapshot!
    const selected = await defaultDatasetService.getDatasetSnapshot('ds-alpha');
    expect(selected).not.toBeNull();
    expect(selected?.metadata.engineVersion).toBe('0.2.0');
    expect(selected?.snapshot.engineVersion).toBe('0.2.0');
    expect(selected?.snapshot.cases[0].path).toEqual(['Canonical-0.2.0-Path']);

    // Calling process route should reflect the canonical snapshot
    const processReq = new NextRequest('http://localhost:3000/api/v1/datasets/ds-alpha/process');
    const processRes = await getProcessRoute(processReq, { params: Promise.resolve({ id: 'ds-alpha' }) });
    const processJson = await processRes.json();
    expect(processJson.meta.engineVersion).toBe('0.2.0');
    expect(processJson.data.variants[0].path).toEqual(['Canonical-0.2.0-Path']);

    // Calling analytics route should also reflect the canonical snapshot
    const analyticsReq = new NextRequest('http://localhost:3000/api/v1/datasets/ds-alpha/analytics');
    const analyticsRes = await getAnalyticsRoute(analyticsReq, { params: Promise.resolve({ id: 'ds-alpha' }) });
    const analyticsJson = await analyticsRes.json();
    expect(analyticsJson.meta.engineVersion).toBe('0.2.0');
  });
});
