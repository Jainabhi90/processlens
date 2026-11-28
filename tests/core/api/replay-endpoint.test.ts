import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { GET as getReplay } from '../../../src/app/api/v1/datasets/[id]/replay/route';
import type { NextRequest } from 'next/server';
import type { CaseInput, Event } from '../../../src/contracts';

function createMockRequest(url: string): NextRequest {
  return new Request(url) as unknown as NextRequest;
}

describe('AR-07: Replay Endpoint Integration (GET /api/v1/datasets/:id/replay)', () => {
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

  it('returns 404 for unknown dataset ID', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/unknown-ds/replay');
    const res = await getReplay(req, { params: Promise.resolve({ id: 'unknown-ds' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('DATASET_NOT_FOUND');
  });

  it('returns 400 for invalid or negative cursor parameter', async () => {
    const req1 = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/replay?cursor=bad');
    const res1 = await getReplay(req1, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res1.status).toBe(400);

    const req2 = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/replay?cursor=-100');
    const res2 = await getReplay(req2, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res2.status).toBe(400);
  });

  it('returns 400 when cursor query parameter is repeated', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/replay?cursor=1000&cursor=2000');
    const res = await getReplay(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 when unexpected query parameters are present', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/replay?cursor=1000&extraParam=true');
    const res = await getReplay(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 when cursor is non-integer decimal', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/replay?cursor=100.5');
    const res = await getReplay(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('handles empty dataset gracefully without throwing', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-replay-empty',
        inputHash: 'hash-empty',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: [],
        sop: [],
        events: [],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-replay-empty',
        inputHash: 'hash-empty',
        engineVersion: '0.2.0',
        cases: [],
        findings: [],
      }
    );

    // Without cursor: returns ReplayTimeline
    const reqTimeline = createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-empty/replay');
    const resTimeline = await getReplay(reqTimeline, { params: Promise.resolve({ id: 'ds-replay-empty' }) });
    expect(resTimeline.status).toBe(200);
    const bodyTimeline = await resTimeline.json();
    expect(bodyTimeline.data.minMs).toBeNull();
    expect(bodyTimeline.data.maxMs).toBeNull();
    expect(bodyTimeline.data.entries).toHaveLength(0);

    // With cursor: returns ReplaySnapshot
    const reqSnapshot = createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-empty/replay?cursor=0');
    const resSnapshot = await getReplay(reqSnapshot, { params: Promise.resolve({ id: 'ds-replay-empty' }) });
    expect(resSnapshot.status).toBe(200);
    const bodySnapshot = await resSnapshot.json();
    expect(bodySnapshot.data.asOfMs).toBe(0);
    expect(bodySnapshot.data.cases).toHaveLength(0);
    expect(bodySnapshot.data.counts.waiting).toBe(0);
  });

  it('reconstructs state deterministically with waiting-between-steps and backward seek', async () => {
    const cases: CaseInput[] = [
      {
        caseId: 'CASE-1',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      },
    ];

    const events: Event[] = [
      {
        eventId: 'ev-1',
        caseId: 'CASE-1',
        activity: 'Intake',
        lifecycle: 'Start',
        tsMs: 2000,
        actorId: 'user1',
        department: 'Ops',
        system: 'SysA',
        stepInstance: 'st-1',
        sourceRow: 1,
      },
      {
        eventId: 'ev-2',
        caseId: 'CASE-1',
        activity: 'Intake',
        lifecycle: 'Complete',
        tsMs: 3000,
        actorId: 'user1',
        department: 'Ops',
        system: 'SysA',
        stepInstance: 'st-1',
        sourceRow: 2,
      },
      {
        eventId: 'ev-3',
        caseId: 'CASE-1',
        activity: 'Review',
        lifecycle: 'Start',
        tsMs: 5000,
        actorId: 'user1',
        department: 'Ops',
        system: 'SysA',
        stepInstance: 'st-2',
        sourceRow: 3,
      },
      {
        eventId: 'ev-4',
        caseId: 'CASE-1',
        activity: 'Review',
        lifecycle: 'Complete',
        tsMs: 6000,
        actorId: 'user1',
        department: 'Ops',
        system: 'SysA',
        stepInstance: 'st-2',
        sourceRow: 4,
      },
    ];

    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-replay-deterministic',
        inputHash: 'hash-det',
        scenario: 'procurement',
        schemaVersion: '2',
        cases,
        sop: [
          { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
          { route: 'Standard', sequence: 2, activity: 'Review', control: 'Mandatory' },
        ],
        events,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-replay-deterministic',
        inputHash: 'hash-det',
        engineVersion: '0.2.0',
        cases: [],
        findings: [],
      }
    );

    // 1. Cursor at 1500: Case is queued / waiting (opened at 1000, no start yet)
    const res1 = await getReplay(
      createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-deterministic/replay?cursor=1500'),
      { params: Promise.resolve({ id: 'ds-replay-deterministic' }) }
    );
    const body1 = await res1.json();
    expect(body1.data.counts.waiting).toBe(1);
    expect(body1.data.cases[0].state).toBe('waiting');

    // 2. Cursor at 2500: Active / processing Intake
    const res2 = await getReplay(
      createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-deterministic/replay?cursor=2500'),
      { params: Promise.resolve({ id: 'ds-replay-deterministic' }) }
    );
    const body2 = await res2.json();
    expect(body2.data.counts.processing).toBe(1);
    expect(body2.data.cases[0].state).toBe('processing');

    // 3. Cursor at 4000: Waiting between steps (Intake complete, Review not started yet)
    const res3 = await getReplay(
      createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-deterministic/replay?cursor=4000'),
      { params: Promise.resolve({ id: 'ds-replay-deterministic' }) }
    );
    const body3 = await res3.json();
    expect(body3.data.counts.waiting).toBe(1);
    expect(body3.data.cases[0].state).toBe('waiting');

    // 4. Cursor at 7000: Demonstrably completed (Review complete at 6000)
    const res4 = await getReplay(
      createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-deterministic/replay?cursor=7000'),
      { params: Promise.resolve({ id: 'ds-replay-deterministic' }) }
    );
    const body4 = await res4.json();
    expect(body4.data.counts.completed).toBe(1);
    expect(body4.data.cases[0].state).toBe('completed');

    // 5. Backward seek back to 2500: Must produce exact same state as step 2 without future leakage
    const res5 = await getReplay(
      createMockRequest('http://localhost:3000/api/v1/datasets/ds-replay-deterministic/replay?cursor=2500'),
      { params: Promise.resolve({ id: 'ds-replay-deterministic' }) }
    );
    const body5 = await res5.json();
    expect(body5.data.cases[0].state).toBe('processing');
    expect(body5.data.cases[0].eventIds).not.toContain('ev-3');
    expect(body5.data.cases[0].eventIds).not.toContain('ev-4');
  });
});
