import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NextRequest } from 'next/server';
import type { CaseInput, CaseResult } from '@/contracts';
import { createDatabase, DatabaseSync, setDatabase } from '@/server/database';
import { defaultDatasetService } from '@/server/datasets';
import {
  GET as getExecutive,
  POST as postExecutive,
} from '@/app/api/v1/datasets/[id]/executive/route';

function createMockGetRequest(url: string): NextRequest {
  return new Request(url) as unknown as NextRequest;
}

function createMockPostRequest(url: string, body: unknown): NextRequest {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe('Executive Endpoint Integration (GET & POST /api/v1/datasets/:id/executive)', () => {
  let db: DatabaseSync;

  const cases: CaseInput[] = [
    {
      caseId: 'CASE-01',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Approved',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'HQ',
    },
    {
      caseId: 'CASE-02',
      openedAtMs: 2000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'Normal',
      complexity: 'High',
      channel: 'Email',
      site: 'Branch',
    },
  ];

  const snapshotCases: CaseResult[] = [
    {
      caseId: 'CASE-01',
      route: 'Standard',
      path: ['Review', 'Approval'],
      completedPath: ['Review', 'Approval'],
      status: 'Completed',
      elapsedMin: 150,
      elapsedKind: 'final',
      longestWait: null,
      flags: [],
      dataQuality: 'complete',
      evidenceIds: ['E1', 'E2'],
      activities: [
        {
          key: 'Review_0',
          name: 'Review',
          startMs: 1000,
          endMs: 3001000,
          waitMin: 10,
          processMin: 40,
          startEventId: 'E1',
          endEventId: 'E2',
          flags: [],
        },
        {
          key: 'Approval_1',
          name: 'Approval',
          startMs: 3001000,
          endMs: 9001000,
          waitMin: 80,
          processMin: 20,
          startEventId: 'E3',
          endEventId: 'E4',
          flags: [],
        },
      ],
    },
    {
      caseId: 'CASE-02',
      route: 'Standard',
      path: ['Review'],
      completedPath: [],
      status: 'In progress',
      elapsedMin: 200,
      elapsedKind: 'observed',
      longestWait: null,
      flags: [],
      dataQuality: 'complete',
      evidenceIds: ['E5'],
      activities: [
        {
          key: 'Review_0',
          name: 'Review',
          startMs: 2000,
          endMs: 14002000,
          waitMin: 150,
          processMin: 50,
          startEventId: 'E5',
          endEventId: 'E6',
          flags: [],
        },
      ],
    },
  ];

  const events = [
    {
      eventId: 'E1',
      caseId: 'CASE-01',
      activity: 'Review',
      lifecycle: 'Start' as const,
      tsMs: 1000,
      actorId: 'U1',
      department: 'Finance',
      system: 'ERP',
      stepInstance: 'S1',
      sourceRow: 1,
    },
    {
      eventId: 'E2',
      caseId: 'CASE-01',
      activity: 'Review',
      lifecycle: 'Complete' as const,
      tsMs: 3001000,
      actorId: 'U1',
      department: 'Finance',
      system: 'ERP',
      stepInstance: 'S1',
      sourceRow: 2,
    },
    {
      eventId: 'E3',
      caseId: 'CASE-01',
      activity: 'Approval',
      lifecycle: 'Start' as const,
      tsMs: 3001000,
      actorId: 'U2',
      department: 'Exec',
      system: 'ERP',
      stepInstance: 'S2',
      sourceRow: 3,
    },
    {
      eventId: 'E4',
      caseId: 'CASE-01',
      activity: 'Approval',
      lifecycle: 'Complete' as const,
      tsMs: 9001000,
      actorId: 'U2',
      department: 'Exec',
      system: 'ERP',
      stepInstance: 'S2',
      sourceRow: 4,
    },
    {
      eventId: 'E5',
      caseId: 'CASE-02',
      activity: 'Review',
      lifecycle: 'Start' as const,
      tsMs: 2000,
      actorId: 'U1',
      department: 'Finance',
      system: 'ERP',
      stepInstance: 'S3',
      sourceRow: 5,
    },
  ];

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);

    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-exec-test',
        inputHash: 'hash-exec',
        scenario: 'procurement',
        schemaVersion: '2',
        cases,
        sop: [
          { route: 'Standard', sequence: 1, activity: 'Review', control: 'Mandatory' as const },
          { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Mandatory' as const },
        ],
        events,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-exec-test',
        inputHash: 'hash-exec',
        engineVersion: '0.2.0',
        cases: snapshotCases,
        findings: [],
      }
    );
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('returns 400 when dataset ID is missing or empty', async () => {
    const req = createMockGetRequest('http://localhost:3000/api/v1/datasets/%20/executive');
    const res = await getExecutive(req, { params: Promise.resolve({ id: ' ' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 404 when dataset does not exist', async () => {
    const req = createMockGetRequest('http://localhost:3000/api/v1/datasets/non-existent/executive');
    const res = await getExecutive(req, { params: Promise.resolve({ id: 'non-existent' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns 200 with full executive payload for valid dataset', async () => {
    const req = createMockGetRequest('http://localhost:3000/api/v1/datasets/ds-exec-test/executive');
    const res = await getExecutive(req, { params: Promise.resolve({ id: 'ds-exec-test' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('meta');
    expect(body.meta.datasetId).toBe('ds-exec-test');

    const data = body.data;
    expect(data.datasetName).toBeDefined();
    expect(data.health).toBeDefined();
    expect(data.health.overallScore).toBeGreaterThanOrEqual(0);
    expect(data.health.overallScore).toBeLessThanOrEqual(100);
    expect(data.health.totalCases).toBe(2);
    expect(data.health.auditTrail.factors.length).toBe(3);

    expect(Array.isArray(data.bottlenecks)).toBe(true);
    expect(data.bottlenecks.length).toBeGreaterThan(0);
    expect(data.bottlenecks[0].activity).toBeDefined();

    expect(Array.isArray(data.opportunities)).toBe(true);
    expect(Array.isArray(data.actions)).toBe(true);
    expect(Array.isArray(data.simulations)).toBe(true);
  });

  it('filters executive metrics by cohort query parameter', async () => {
    const req = createMockGetRequest('http://localhost:3000/api/v1/datasets/ds-exec-test/executive?status=Completed');
    const res = await getExecutive(req, { params: Promise.resolve({ id: 'ds-exec-test' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.health.totalCases).toBe(1);
    expect(body.data.health.completedCases).toBe(1);
  });

  it('runs on-demand simulation via POST', async () => {
    const postReq = createMockPostRequest('http://localhost:3000/api/v1/datasets/ds-exec-test/executive', {
      activity: 'Review',
      fraction: 0.5,
    });

    const res = await postExecutive(postReq, { params: Promise.resolve({ id: 'ds-exec-test' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveProperty('projected');
    expect(body.data).toHaveProperty('baseline');
    expect(body.data).toHaveProperty('delta');
  });

  it('rejects POST simulation with invalid fraction', async () => {
    const postReq = createMockPostRequest('http://localhost:3000/api/v1/datasets/ds-exec-test/executive', {
      activity: 'Review',
      fraction: 1.5,
    });

    const res = await postExecutive(postReq, { params: Promise.resolve({ id: 'ds-exec-test' }) });
    expect(res.status).toBe(400);
  });

  it('runs successfully against official PS03_2_Procure_to_Pay workbook', async () => {
    const { readFileSync } = await import('node:fs');
    const bytes = readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');
    const importReport = await defaultDatasetService.importWorkbook(bytes, {
      name: 'Official Procurement',
      scenario: 'procurement',
    });
    expect(importReport.datasetId).toBeDefined();
    const id = importReport.datasetId!;

    const req = createMockGetRequest(`http://localhost:3000/api/v1/datasets/${id}/executive`);
    const res = await getExecutive(req, { params: Promise.resolve({ id }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.data.health.totalCases).toBe(125);
    expect(body.data.health.overallScore).toBeGreaterThan(0);
    expect(body.data.bottlenecks.length).toBeGreaterThan(0);
    expect(body.data.actions.length).toBeGreaterThan(0);
  });
});
