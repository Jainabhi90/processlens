import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { POST as postSimulate } from '../../../src/app/api/v1/datasets/[id]/simulate/route';
import { NextRequest } from 'next/server';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';

describe('Simulate REST API Endpoint: POST /api/v1/datasets/[id]/simulate', () => {
  let db: DatabaseSync;

  const mockDataset: NormalizedDataset = {
    datasetId: 'ds-sim-test',
    scenario: 'procurement',
    schemaVersion: '2',
    inputHash: 'hash-sim-123',
    cases: [
      {
        caseId: 'CASE-1',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'High',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      },
      {
        caseId: 'CASE-2',
        openedAtMs: 2000,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'High',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      },
    ],
    events: [],
    sop: [
      { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Mandatory' },
    ],
    policies: [],
    employees: [],
    sourceRecords: [],
    issues: [],
  };

  const mockSnapshot: Snapshot = {
    datasetId: 'ds-sim-test',
    inputHash: 'hash-sim-123',
    engineVersion: '0.2.0',
    cases: [
      {
        caseId: 'CASE-1',
        path: ['Intake', 'Approval'],
        completedPath: ['Intake', 'Approval'],
        activities: [
          {
            key: 'c1-act-1',
            name: 'Intake',
            startMs: 1000,
            endMs: 2000,
            waitMin: 0,
            processMin: 1,
            startEventId: 'e1',
            endEventId: 'e2',
            flags: [],
          },
          {
            key: 'c1-act-2',
            name: 'Approval',
            startMs: 3000,
            endMs: 5000,
            waitMin: 20,
            processMin: 2,
            startEventId: 'e3',
            endEventId: 'e4',
            flags: [],
          },
        ],
        status: 'Completed',
        elapsedMin: 30,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: [],
        evidenceIds: ['ev-c1'],
        dataQuality: 'complete',
      },
      {
        caseId: 'CASE-2',
        path: ['Intake', 'Approval'],
        completedPath: ['Intake', 'Approval'],
        activities: [
          {
            key: 'c2-act-1',
            name: 'Intake',
            startMs: 2000,
            endMs: 3000,
            waitMin: 0,
            processMin: 1,
            startEventId: 'e5',
            endEventId: 'e6',
            flags: [],
          },
          {
            key: 'c2-act-2',
            name: 'Approval',
            startMs: 4000,
            endMs: 6000,
            waitMin: 40,
            processMin: 2,
            startEventId: 'e7',
            endEventId: 'e8',
            flags: [],
          },
        ],
        status: 'Completed',
        elapsedMin: 50,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: [],
        evidenceIds: ['ev-c2'],
        dataQuality: 'complete',
      },
    ],
    findings: [],
  };

  beforeAll(() => {
    process.on('unhandledRejection', (reason: unknown) => {
      if (
        reason &&
        typeof reason === 'object' &&
        'code' in reason &&
        (reason as { code: string }).code === 'ERR_INVALID_STATE'
      ) {
        return;
      }
    });
  });

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
    defaultDatasetService.saveDatasetAtomic(mockDataset, mockSnapshot, [], undefined, 'Simulation Test');
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('executes real POST simulation and returns valid baseline, projected, delta and audit results', async () => {
    const req = new NextRequest('http://localhost:3000/api/v1/datasets/ds-sim-test/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        interventions: [
          {
            kind: 'reduceWait',
            activity: 'Approval',
            fraction: 0.5,
          },
        ],
        filter: {
          status: 'Completed',
        },
      }),
    });

    const res = await postSimulate(req, { params: Promise.resolve({ id: 'ds-sim-test' }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('meta');
    expect(body.meta.datasetId).toBe('ds-sim-test');

    const data = body.data;
    expect(data.baseline.sampleSize).toBe(2);
    expect(data.projected.sampleSize).toBe(2);
    expect(data.affectedCaseIds).toEqual(['CASE-1', 'CASE-2']);
    expect(data.rejectedCaseIds).toEqual([]);

    // Baseline queue: 20 + 40 = 60 min. Projected: 10 + 20 = 30 min. Delta: 30 min.
    expect(data.baseline.totalQueueMin).toBe(60);
    expect(data.projected.totalQueueMin).toBe(30);
    expect(data.delta.queueMin).toBe(30);

    // Baseline elapsed: [30, 50] (median index rank = Math.ceil(0.5 * 2) - 1 = 0 -> 30)
    // Projected elapsed: [20, 30] (median index rank = 0 -> 20)
    expect(data.baseline.elapsed.median).toBe(30);
    expect(data.projected.elapsed.median).toBe(20);
    expect(data.delta.medianElapsedMin).toBe(10);
  });

  it('rejects invalid parameters with HTTP 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/v1/datasets/ds-sim-test/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        interventions: [
          {
            kind: 'reduceWait',
            activity: 'Approval',
            fraction: 1.5, // Invalid > 1.0
          },
        ],
      }),
    });

    const res = await postSimulate(req, { params: Promise.resolve({ id: 'ds-sim-test' }) });
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns HTTP 404 for nonexistent dataset', async () => {
    const req = new NextRequest('http://localhost:3000/api/v1/datasets/nonexistent/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        interventions: [
          {
            kind: 'reduceWait',
            activity: 'Approval',
            fraction: 0.2,
          },
        ],
      }),
    });

    const res = await postSimulate(req, { params: Promise.resolve({ id: 'nonexistent' }) });
    expect(res.status).toBe(404);
  });
});
