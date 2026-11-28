import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { GET as getRisk } from '../../../src/app/api/v1/datasets/[id]/risk/route';
import type { NextRequest } from 'next/server';
import type { CaseInput } from '../../../src/contracts';

function createMockRequest(url: string): NextRequest {
  return new Request(url) as unknown as NextRequest;
}

describe('AR-06: Risk Endpoint Integration (GET /api/v1/datasets/:id/risk)', () => {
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

  it('returns 400 when asOfMs is missing', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk');
    const res = await getRisk(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 when asOfMs is invalid or negative', async () => {
    const req1 = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk?asOfMs=invalid');
    const res1 = await getRisk(req1, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res1.status).toBe(400);

    const req2 = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk?asOfMs=-500');
    const res2 = await getRisk(req2, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res2.status).toBe(400);
  });

  it('returns 400 when asOfMs is repeated', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk?asOfMs=1000&asOfMs=2000');
    const res = await getRisk(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 when unexpected query parameters are present', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk?asOfMs=1000&unknownParam=val');
    const res = await getRisk(req, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 400 when asOfMs is non-integer or zero', async () => {
    const req1 = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk?asOfMs=0');
    const res1 = await getRisk(req1, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res1.status).toBe(400);

    const req2 = createMockRequest('http://localhost:3000/api/v1/datasets/ds-1/risk?asOfMs=123.45');
    const res2 = await getRisk(req2, { params: Promise.resolve({ id: 'ds-1' }) });
    expect(res2.status).toBe(400);
  });

  it('returns 404 for unknown dataset ID', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/unknown-ds/risk?asOfMs=10000');
    const res = await getRisk(req, { params: Promise.resolve({ id: 'unknown-ds' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('DATASET_NOT_FOUND');
  });

  it('returns 200 with canonical { data, meta } envelope and no future leakage', async () => {
    // Seed dataset with 10 completed cases and 1 target in-progress case
    const cases: CaseInput[] = Array.from({ length: 10 }, (_, i): CaseInput => ({
      caseId: `C-${i + 1}`,
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    }));

    cases.push({
      caseId: 'TARGET-1',
      openedAtMs: 1000,
      status: 'In progress' as const,
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    });

    const events = [];
    for (let i = 0; i < 10; i++) {
      const cId = `C-${i + 1}`;
      events.push(
        {
          eventId: `ev-${cId}-1`,
          caseId: cId,
          activity: 'Review',
          lifecycle: 'Start' as const,
          tsMs: 2000 + i * 100,
          actorId: 'user1',
          department: 'Ops',
          system: 'SysA',
          stepInstance: `st-${cId}`,
          sourceRow: i * 2 + 1,
        },
        {
          eventId: `ev-${cId}-2`,
          caseId: cId,
          activity: 'Review',
          lifecycle: 'Complete' as const,
          tsMs: 2500 + i * 100,
          actorId: 'user1',
          department: 'Ops',
          system: 'SysA',
          stepInstance: `st-${cId}`,
          sourceRow: i * 2 + 2,
        }
      );
    }

    // TARGET-1 has a past event and future event
    events.push(
      {
        eventId: 'ev-t-1',
        caseId: 'TARGET-1',
        activity: 'Review',
        lifecycle: 'Start' as const,
        tsMs: 3000,
        actorId: 'user1',
        department: 'Ops',
        system: 'SysA',
        stepInstance: 'st-t1',
        sourceRow: 50,
      },
      {
        eventId: 'ev-t-future',
        caseId: 'TARGET-1',
        activity: 'Review',
        lifecycle: 'Complete' as const,
        tsMs: 10000, // Future event relative to asOfMs = 5000
        actorId: 'user1',
        department: 'Ops',
        system: 'SysA',
        stepInstance: 'st-t1',
        sourceRow: 51,
      }
    );

    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-risk-test',
        inputHash: 'hash-risk',
        scenario: 'procurement',
        schemaVersion: '2',
        cases,
        sop: [
          { route: 'Standard', sequence: 1, activity: 'Review', control: 'Mandatory' as const },
        ],
        events,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-risk-test',
        inputHash: 'hash-risk',
        engineVersion: '0.2.0',
        cases: [],
        findings: [],
      }
    );

    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-risk-test/risk?asOfMs=5000');
    const res = await getRisk(req, { params: Promise.resolve({ id: 'ds-risk-test' }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('meta');
    expect(body.meta.datasetId).toBe('ds-risk-test');
    expect(body.meta.schemaVersion).toBe('2');
    expect(body.meta.engineVersion).toBe('0.2.0');

    expect(body.data.asOfMs).toBe(5000);
    expect(body.data.trainingCutoffMs).toBe(5000);
    expect(Array.isArray(body.data.risks)).toBe(true);

    const targetRisk = body.data.risks.find((r: { caseId: string }) => r.caseId === 'TARGET-1');
    expect(targetRisk).toBeDefined();
    expect(targetRisk.state).toBe('processing'); // strictly processing at 5000, not completed by 10000 future event
    expect(targetRisk.eventIds).not.toContain('ev-t-future');
    expect(targetRisk.sampleSize).toBe(10);
    expect(['normal', 'watch', 'high', 'unknown']).toContain(targetRisk.level);
    expect(targetRisk.historicalCaseIds).toHaveLength(10);
  });
});
