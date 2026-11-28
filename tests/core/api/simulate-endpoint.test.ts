import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { POST as postSimulate } from '../../../src/app/api/v1/datasets/[id]/simulate/route';
import type { NextRequest } from 'next/server';
import type { CaseInput, CaseResult } from '../../../src/contracts';

function createMockPostRequest(url: string, body: unknown): NextRequest {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe('AR-05 / AR-08: Simulate Endpoint Integration (POST /api/v1/datasets/:id/simulate)', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('returns 400 for malformed JSON body', async () => {
    const req = new Request('http://localhost:3000/api/v1/datasets/ds-1/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'invalid-json{',
    }) as unknown as NextRequest;

    const res = await postSimulate(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 422 for invalid intervention parameters', async () => {
    // Missing activity for reduceWait
    const req1 = createMockPostRequest('http://localhost:3000/api/v1/datasets/ds-1/simulate', {
      interventions: [{ kind: 'reduceWait', fraction: 0.5 }],
    });
    const res1 = await postSimulate(req1, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res1.status).toBe(422);
    const body1 = await res1.json();
    expect(body1.error.code).toBe('UNPROCESSABLE_ENTITY');

    // Fraction out of bounds (> 1)
    const req2 = createMockPostRequest('http://localhost:3000/api/v1/datasets/ds-1/simulate', {
      interventions: [{ kind: 'reduceWait', activity: 'Approval', fraction: 1.5 }],
    });
    const res2 = await postSimulate(req2, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res2.status).toBe(422);
  });

  it('returns 404 for unknown dataset ID', async () => {
    const req = createMockPostRequest('http://localhost:3000/api/v1/datasets/unknown-ds/simulate', {
      interventions: [{ kind: 'reduceWait', activity: 'Approval', fraction: 0.3 }],
    });
    const res = await postSimulate(req, { params: Promise.resolve({ id: 'unknown-ds' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('DATASET_NOT_FOUND');
  });

  it('returns 200 with canonical { data, meta } envelope and accurate projections', async () => {
    const cases: CaseInput[] = [
      {
        caseId: 'C-1',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'SiteA',
      },
      {
        caseId: 'C-2',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'SiteA',
      },
    ];

    const caseResults: CaseResult[] = [
      {
        caseId: 'C-1',
        path: ['Approval'],
        completedPath: ['Approval'],
        activities: [
          {
            key: 'act-1',
            name: 'Approval',
            startMs: 1000,
            endMs: 2000,
            waitMin: 10,
            processMin: 1,
            startEventId: 's-1',
            endEventId: 'e-1',
            flags: [],
          },
        ],
        status: 'Completed',
        elapsedMin: 20,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: [],
        evidenceIds: ['ev-1'],
        dataQuality: 'complete',
      },
      {
        caseId: 'C-2',
        path: ['Approval'],
        completedPath: ['Approval'],
        activities: [
          {
            key: 'act-2',
            name: 'Approval',
            startMs: 1000,
            endMs: 2000,
            waitMin: 20,
            processMin: 1,
            startEventId: 's-2',
            endEventId: 'e-2',
            flags: [],
          },
        ],
        status: 'Completed',
        elapsedMin: 30,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: [],
        evidenceIds: ['ev-2'],
        dataQuality: 'complete',
      },
    ];

    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-sim-test',
        inputHash: 'hash-sim',
        scenario: 'procurement',
        schemaVersion: '2',
        cases,
        sop: [],
        events: [],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-sim-test',
        inputHash: 'hash-sim',
        cases: caseResults,
        findings: [],
        engineVersion: '0.2.0',
      }
    );

    const req = createMockPostRequest('http://localhost:3000/api/v1/datasets/ds-sim-test/simulate', {
      interventions: [
        {
          kind: 'reduceWait',
          activity: 'Approval',
          fraction: 0.5,
        },
      ],
    });

    const res = await postSimulate(req, { params: Promise.resolve({ id: 'ds-sim-test' }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.meta.datasetId).toBe('ds-sim-test');
    expect(body.meta.engineVersion).toBe('0.2.0');

    const sim = body.data;
    expect(sim.baseline.sampleSize).toBe(2);
    expect(sim.baseline.totalQueueMin).toBe(30); // 10 + 20
    expect(sim.delta.queueMin).toBe(-15); // C12: signed delta projected - baseline = 15 - 30 = -15
    expect(sim.projected.totalQueueMin).toBe(15); // 30 - 15
    expect(sim.affectedCaseIds).toEqual(['C-1', 'C-2']);
    expect(sim.rejectedCaseIds).toEqual([]);
  });

  it('accepts direct { activity, fraction } payload and enforces 0% identity', async () => {
    const cases: CaseInput[] = [
      {
        caseId: 'C-ID',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'SiteA',
      },
    ];

    const caseResults: CaseResult[] = [
      {
        caseId: 'C-ID',
        path: ['Review'],
        completedPath: ['Review'],
        activities: [
          {
            key: 'act-id',
            name: 'Review',
            startMs: 1000,
            endMs: 2000,
            waitMin: 40,
            processMin: 5,
            startEventId: 's-id',
            endEventId: 'e-id',
            flags: [],
          },
        ],
        status: 'Completed',
        elapsedMin: 45,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: [],
        evidenceIds: ['ev-id'],
        dataQuality: 'complete',
      },
    ];

    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-sim-identity',
        inputHash: 'hash-identity',
        scenario: 'procurement',
        schemaVersion: '2',
        cases,
        sop: [],
        events: [],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-sim-identity',
        inputHash: 'hash-identity',
        cases: caseResults,
        findings: [],
        engineVersion: '0.2.0',
      }
    );

    // 0% fraction is identity
    const req = createMockPostRequest('http://localhost:3000/api/v1/datasets/ds-sim-identity/simulate', {
      activity: 'Review',
      fraction: 0,
    });

    const res = await postSimulate(req, { params: Promise.resolve({ id: 'ds-sim-identity' }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    const sim = body.data;
    expect(sim.delta.queueMin).toBe(0);
    expect(sim.projected.totalQueueMin).toBe(sim.baseline.totalQueueMin);
    expect(sim.waitSavedMin).toBe(0);
    expect(sim.eligibleCaseCount).toBe(1);
  });
});
