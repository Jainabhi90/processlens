import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';
import { CANONICAL_ENGINE_VERSION, CANONICAL_SCHEMA_VERSION } from '../../../src/contracts';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { DatasetService, defaultDatasetService } from '../../../src/server/datasets';
import { insertSnapshotRecord } from '../../../src/server/datasets/storage';
import { GET as getProcessRoute } from '../../../src/app/api/v1/datasets/[id]/process/route';
import { GET as getAnalyticsRoute } from '../../../src/app/api/v1/datasets/[id]/analytics/route';
import { NextRequest } from 'next/server';

describe('DatasetService & API Route Integration', () => {
  let db: DatabaseSync;
  let service: DatasetService;

  const datasetA: NormalizedDataset = {
    datasetId: 'ds-alpha',
    inputHash: 'hash-alpha',
    scenario: 'procurement',
    schemaVersion: CANONICAL_SCHEMA_VERSION,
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
  };

  const snapshotA: Snapshot = {
    datasetId: 'ds-alpha',
    inputHash: 'hash-alpha',
    engineVersion: CANONICAL_ENGINE_VERSION,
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
    schemaVersion: CANONICAL_SCHEMA_VERSION,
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
  };

  const snapshotB: Snapshot = {
    datasetId: 'ds-beta',
    inputHash: 'hash-beta',
    engineVersion: CANONICAL_ENGINE_VERSION,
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
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  // Requirement 1: Two datasets with overlapping case IDs
  it('1. isolates two datasets with overlapping case IDs without data leakage', async () => {
    service.saveDatasetAtomic(datasetA, snapshotA);
    service.saveDatasetAtomic(datasetB, snapshotB);

    // Case lookup in Dataset A
    const detailA = await service.getCaseDetail('ds-alpha', 'CASE-SHARED-ID');
    expect(detailA).not.toBeNull();
    expect(detailA?.datasetId).toBe('ds-alpha');
    expect(detailA?.result.route).toBe('Standard-Alpha');
    expect(detailA?.result.status).toBe('Completed');
    expect(detailA?.input?.site).toBe('Site-Alpha');
    expect(detailA?.events[0].eventId).toBe('EVT-A1');

    // Case lookup in Dataset B
    const detailB = await service.getCaseDetail('ds-beta', 'CASE-SHARED-ID');
    expect(detailB).not.toBeNull();
    expect(detailB?.datasetId).toBe('ds-beta');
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
    expect(snapData?.metadata.schemaVersion).toBe(CANONICAL_SCHEMA_VERSION);
    expect(snapData?.metadata.engineVersion).toBe(CANONICAL_ENGINE_VERSION);
    expect('datasetId' in (snapData?.metadata ?? {})).toBe(true);

    // Test Process route response metadata
    const processReq = new NextRequest('http://localhost:3000/api/v1/datasets/ds-alpha/process');
    const processRes = await getProcessRoute(processReq, { params: Promise.resolve({ id: 'ds-alpha' }) });
    expect(processRes.status).toBe(200);
    const processJson = await processRes.json();
    expect(processJson.meta).toBeDefined();
    expect(processJson.meta.datasetId).toBe('ds-alpha');
    expect(processJson.meta.schemaVersion).toBe(CANONICAL_SCHEMA_VERSION);
    expect(processJson.meta.engineVersion).toBe(CANONICAL_ENGINE_VERSION);
    expect(processJson.meta.id).toBeUndefined();

    // Test Analytics route response metadata
    const analyticsReq = new NextRequest('http://localhost:3000/api/v1/datasets/ds-alpha/analytics');
    const analyticsRes = await getAnalyticsRoute(analyticsReq, { params: Promise.resolve({ id: 'ds-alpha' }) });
    expect(analyticsRes.status).toBe(200);
    const analyticsJson = await analyticsRes.json();
    expect(analyticsJson.meta).toBeDefined();
    expect(analyticsJson.meta.datasetId).toBe('ds-alpha');
    expect(analyticsJson.meta.schemaVersion).toBe(CANONICAL_SCHEMA_VERSION);
    expect(analyticsJson.meta.engineVersion).toBe(CANONICAL_ENGINE_VERSION);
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
