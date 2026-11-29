import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../src/server/database';
import { defaultDatasetService } from '../../src/server/datasets';
import { GET as getReport, POST as postReport } from '../../src/app/api/v1/datasets/[id]/report/route';
import type { NextRequest } from 'next/server';
import type { CaseInput, Event, SOPStep, CaseResult } from '../../src/contracts';

function createMockRequest(url: string, init?: RequestInit): NextRequest {
  return new Request(url, init) as unknown as NextRequest;
}

describe('Audit Report API Endpoints (/api/v1/datasets/:id/report)', () => {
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

  const sampleCases: CaseInput[] = [
    {
      caseId: 'CASE-01',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    },
  ];

  const sampleEvents: Event[] = [
    {
      eventId: 'ev-1',
      caseId: 'CASE-01',
      activity: 'Review',
      lifecycle: 'Start',
      tsMs: 1500,
      actorId: 'user1',
      department: 'Finance',
      system: 'SysA',
      stepInstance: 'si-1',
      sourceRow: 1,
    },
    {
      eventId: 'ev-2',
      caseId: 'CASE-01',
      activity: 'Review',
      lifecycle: 'Complete',
      tsMs: 2500,
      actorId: 'user1',
      department: 'Finance',
      system: 'SysA',
      stepInstance: 'si-1',
      sourceRow: 2,
    },
  ];

  const sampleSop: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Review', control: 'Mandatory' },
  ];

  const sampleReconstructedCases: CaseResult[] = [
    {
      caseId: 'CASE-01',
      status: 'Completed',
      dataQuality: 'complete',
      elapsedMin: 25.0,
      elapsedKind: 'final',
      longestWait: null,
      path: ['Review'],
      completedPath: ['Review'],
      route: 'Standard',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['ev-1', 'ev-2'],
      activities: [
        {
          key: 'act-1',
          name: 'Review',
          startMs: 1500,
          endMs: 2500,
          waitMin: 8.3,
          processMin: 16.7,
          startEventId: 'ev-1',
          endEventId: 'ev-2',
          flags: [],
        },
      ],
    },
  ];

  it('returns 400 for empty or whitespace dataset ID', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/%20/report');
    const res = await getReport(req, { params: Promise.resolve({ id: '   ' }) });
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 404 for non-existent dataset ID', async () => {
    const req = createMockRequest('http://localhost:3000/api/v1/datasets/unknown-ds/report');
    const res = await getReport(req, { params: Promise.resolve({ id: 'unknown-ds' }) });
    expect(res.status).toBe(404);

    const body = await res.json();
    expect(body.error.code).toBe('DATASET_NOT_FOUND');
  });

  it('GET returns 200 with structured JSON report data by default', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-api-test',
        inputHash: 'hash-api',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: sampleCases,
        sop: sampleSop,
        events: sampleEvents,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-api-test',
        inputHash: 'hash-api',
        engineVersion: '0.2.0',
        cases: sampleReconstructedCases,
        findings: [],
      }
    );

    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-api-test/report?format=json');
    const res = await getReport(req, { params: Promise.resolve({ id: 'ds-api-test' }) });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('meta');
    expect(body.meta.datasetId).toBe('ds-api-test');

    const data = body.data;
    expect(data.datasetInfo.name).toBeDefined();
    expect(data.executiveSummary.verdict).toBeDefined();
    expect(data.workflow.topVariants).toBeInstanceOf(Array);
    expect(data.bottlenecks.topQueueActivities).toBeInstanceOf(Array);
    expect(data.compliance.findings).toBeInstanceOf(Array);
    expect(data.recommendations).toBeInstanceOf(Array);
  });

  it('GET returns 200 with application/pdf binary download when format=pdf', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-pdf-test',
        inputHash: 'hash-pdf',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: sampleCases,
        sop: sampleSop,
        events: sampleEvents,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-pdf-test',
        inputHash: 'hash-pdf',
        engineVersion: '0.2.0',
        cases: sampleReconstructedCases,
        findings: [],
      }
    );

    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-pdf-test/report?format=pdf&title=Official%20Audit');
    const res = await getReport(req, { params: Promise.resolve({ id: 'ds-pdf-test' }) });
    expect(res.status).toBe(200);

    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('attachment; filename="processlens_audit_report_');

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    expect(buffer.length).toBeGreaterThan(1000);
    const pdfText = buffer.toString('utf-8');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText.trim().endsWith('%%EOF')).toBe(true);
    expect(pdfText).toContain('Official Audit');
  });

  it('POST returns customized PDF report according to JSON configuration', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-post-test',
        inputHash: 'hash-post',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: sampleCases,
        sop: sampleSop,
        events: sampleEvents,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-post-test',
        inputHash: 'hash-post',
        engineVersion: '0.2.0',
        cases: sampleReconstructedCases,
        findings: [],
      }
    );

    const req = createMockRequest('http://localhost:3000/api/v1/datasets/ds-post-test/report?format=pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Confidential Internal Review',
        classification: 'CONFIDENTIAL',
        preparedFor: 'Chief Risk Officer',
      }),
    });

    const res = await postReport(req, { params: Promise.resolve({ id: 'ds-post-test' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');

    const buffer = Buffer.from(await res.arrayBuffer());
    const pdfString = buffer.toString('utf-8');
    expect(pdfString).toContain('Confidential Internal Review');
    expect(pdfString).toContain('[ CONFIDENTIAL ]');
    expect(pdfString).toContain('Chief Risk Officer');
  });
});
