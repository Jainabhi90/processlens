import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NextRequest } from 'next/server';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import {
  GET as getCopilot,
  POST as postCopilot,
} from '../../../src/app/api/v1/datasets/[id]/copilot/route';
import type { CaseInput, CaseResult, Event, SOPStep } from '../../../src/contracts';

function createMockPostRequest(url: string, body: unknown): NextRequest {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as unknown as NextRequest;
}

function createMockGetRequest(url: string): NextRequest {
  return new Request(url, {
    method: 'GET',
  }) as unknown as NextRequest;
}

describe('Copilot API Endpoints (/api/v1/datasets/:id/copilot)', () => {
  let db: DatabaseSync;
  const datasetId = 'test-ds-copilot';

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);

    const baseTime = 1700000000000;
    const cases: CaseInput[] = [
      { caseId: 'C-01', openedAtMs: baseTime, status: 'Completed', routeAuthorization: 'Standard', priority: 'High', complexity: 'Low', channel: 'Web', site: 'SiteA' },
      { caseId: 'C-02', openedAtMs: baseTime, status: 'Completed', routeAuthorization: 'Standard', priority: 'Normal', complexity: 'Medium', channel: 'Web', site: 'SiteA' },
      { caseId: 'C-03', openedAtMs: baseTime, status: 'Completed', routeAuthorization: 'Standard', priority: 'High', complexity: 'Low', channel: 'Web', site: 'SiteA' },
    ];

    const events: Event[] = [
      { eventId: 'E-01', caseId: 'C-01', activity: 'Registration', lifecycle: 'Start', tsMs: baseTime, actorId: 'A1', department: 'Sales', system: 'CRM', stepInstance: 'SI-1', sourceRow: 2 },
      { eventId: 'E-02', caseId: 'C-01', activity: 'Registration', lifecycle: 'Complete', tsMs: baseTime + 600000, actorId: 'A1', department: 'Sales', system: 'CRM', stepInstance: 'SI-1', sourceRow: 3 },
      { eventId: 'E-03', caseId: 'C-01', activity: 'Manager Approval', lifecycle: 'Start', tsMs: baseTime + 1800000, actorId: 'A2', department: 'Management', system: 'ERP', stepInstance: 'SI-2', sourceRow: 4 },
      { eventId: 'E-04', caseId: 'C-01', activity: 'Manager Approval', lifecycle: 'Complete', tsMs: baseTime + 3600000, actorId: 'A2', department: 'Management', system: 'ERP', stepInstance: 'SI-2', sourceRow: 5 },
    ];

    const sop: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Registration', control: 'Mandatory' },
      { route: 'Standard', sequence: 2, activity: 'Manager Approval', control: 'Mandatory' },
    ];

    const caseResults: CaseResult[] = [
      {
        caseId: 'C-01',
        path: ['Registration', 'Manager Approval'],
        completedPath: ['Registration', 'Manager Approval'],
        activities: [
          { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-01', endEventId: 'E-02', flags: [] },
          { key: '2', name: 'Manager Approval', startMs: baseTime + 1800000, endMs: baseTime + 3600000, waitMin: 20, processMin: 30, startEventId: 'E-03', endEventId: 'E-04', flags: [] },
        ],
        status: 'Completed',
        elapsedMin: 60,
        elapsedKind: 'final',
        longestWait: { activity: 'Manager Approval', stepKey: '2', minutes: 20, eventIds: ['E-03'] },
        route: 'Standard',
        flags: [],
        evidenceIds: ['E-01', 'E-02', 'E-03', 'E-04'],
        dataQuality: 'complete',
      },
      {
        caseId: 'C-02',
        path: ['Registration', 'Manager Approval'],
        completedPath: ['Registration', 'Manager Approval'],
        activities: [
          { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-11', endEventId: 'E-12', flags: [] },
          { key: '2', name: 'Manager Approval', startMs: baseTime + 2400000, endMs: baseTime + 4800000, waitMin: 30, processMin: 40, startEventId: 'E-13', endEventId: 'E-14', flags: [] },
        ],
        status: 'Completed',
        elapsedMin: 80,
        elapsedKind: 'final',
        longestWait: { activity: 'Manager Approval', stepKey: '2', minutes: 30, eventIds: ['E-13'] },
        route: 'Standard',
        flags: [],
        evidenceIds: ['E-11', 'E-12'],
        dataQuality: 'complete',
      },
      {
        caseId: 'C-03',
        path: ['Registration'],
        completedPath: ['Registration'],
        activities: [
          { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-21', endEventId: 'E-22', flags: [] },
        ],
        status: 'Completed',
        elapsedMin: 10,
        elapsedKind: 'final',
        longestWait: null,
        route: 'Standard',
        flags: ['MISSING_MANDATORY'],
        evidenceIds: ['E-21'],
        dataQuality: 'complete',
      },
    ];

    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId,
        inputHash: 'hash-copilot',
        scenario: 'client-delivery',
        schemaVersion: '2',
        cases,
        sop,
        events,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId,
        inputHash: 'hash-copilot',
        cases: caseResults,
        findings: [],
        engineVersion: '1.0.0',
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

  describe('GET /api/v1/datasets/:id/copilot', () => {
    it('returns 400 when dataset id is missing or whitespace', async () => {
      const req = createMockGetRequest('http://localhost:3000/api/v1/datasets/%20/copilot');
      const res = await getCopilot(req, { params: Promise.resolve({ id: '   ' }) });
      expect(res.status).toBe(400);
    });

    it('returns 404 when dataset does not exist', async () => {
      const req = createMockGetRequest('http://localhost:3000/api/v1/datasets/non-existent/copilot');
      const res = await getCopilot(req, { params: Promise.resolve({ id: 'non-existent' }) });
      expect(res.status).toBe(404);
    });

    it('returns 200 with capabilities and suggested questions when dataset exists', async () => {
      const req = createMockGetRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`);
      const res = await getCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.datasetId).toBe(datasetId);
      expect(json.data.suggestedQuestions.length).toBe(7);
      expect(json.data.capabilities).toContain('bottlenecks');
      expect(json.data.capabilities).toContain('sop_violations');
    });
  });

  describe('POST /api/v1/datasets/:id/copilot', () => {
    it('returns 400 for malformed json body', async () => {
      const req = new Request(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json{',
      }) as unknown as NextRequest;

      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.code).toBe('BAD_REQUEST');
    });

    it('returns 422 when message is empty', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: '',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(422);
      const json = await res.json();
      expect(json.error.code).toBe('UNPROCESSABLE_ENTITY');
    });

    it('returns 404 when dataset does not exist', async () => {
      const req = createMockPostRequest('http://localhost:3000/api/v1/datasets/missing-ds/copilot', {
        message: 'Where are our biggest bottlenecks?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: 'missing-ds' }) });
      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error.code).toBe('DATASET_NOT_FOUND');
    });

    it('answers "Where are our biggest bottlenecks?" with evidence and citations', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: 'Where are our biggest bottlenecks?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.message.role).toBe('assistant');
      expect(json.data.message.intent).toBe('bottlenecks');
      expect(json.data.message.content).toContain('Manager Approval');
      expect(json.data.message.evidence.caseIds.length).toBeGreaterThan(0);
      expect(json.data.fallback).toBe(true);
    });

    it('answers "Why might approvals be delayed?" with root cause insights', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: 'Why might approvals be delayed?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.message.intent).toBe('approval_delays');
      expect(json.data.message.content).toContain('Approval');
    });

    it('answers "Which cases violate SOP?" with non-compliant case breakdown', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: 'Which cases violate SOP?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.message.intent).toBe('sop_violations');
      expect(json.data.message.content).toContain('C-03');
    });

    it('answers "What happens if waiting time is reduced by 20%?" with simulation projections', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: 'What happens if waiting time is reduced by 20%?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.message.intent).toBe('simulate_wait_reduction');
      expect(json.data.message.content).toContain('Simulation');
      expect(json.data.message.evidence.metrics?.fraction).toBe(0.2);
    });

    it('returns 401 when authorization header is malformed', async () => {
      const req = new Request(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ',
        },
        body: JSON.stringify({ message: 'Where are our biggest bottlenecks?' }),
      }) as unknown as NextRequest;

      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error.code).toBe('UNAUTHORIZED');
    });

    it('gracefully handles unsupported questions with domain explanation and suggestions', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: 'What is the weather in Tokyo?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.message.intent).toBe('unsupported');
      expect(json.data.message.content).toContain('Out of Scope Query');
      expect(json.data.suggestedNextQuestions.length).toBeGreaterThan(0);
    });

    it('answers "What should management investigate first?" with prioritized P1/P2 plan', async () => {
      const req = createMockPostRequest(`http://localhost:3000/api/v1/datasets/${datasetId}/copilot`, {
        message: 'What should management investigate first?',
      });
      const res = await postCopilot(req, { params: Promise.resolve({ id: datasetId }) });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.message.intent).toBe('management_priorities');
      expect(json.data.message.content).toContain('Management Priorities');
      expect(json.data.suggestedNextQuestions.length).toBeGreaterThan(0);
    });
  });
});
