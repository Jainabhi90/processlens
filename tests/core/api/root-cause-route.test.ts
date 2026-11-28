import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { GET as getRootCause } from '../../../src/app/api/v1/datasets/[id]/root-cause/route';
import type { NormalizedDataset, Snapshot } from '../../../src/contracts';

describe('GET /api/v1/datasets/:id/root-cause endpoint', () => {
  let db: DatabaseSync;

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
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('returns 400 for missing or empty dataset ID', async () => {
    const request = new Request('http://localhost:3000/api/v1/datasets/%20/root-cause');
    const response = await getRootCause(request as unknown as Parameters<typeof getRootCause>[0], { params: Promise.resolve({ id: '   ' }) });
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error.code).toBe('MALFORMED_REQUEST');
  });

  it('returns 404 for unknown dataset ID', async () => {
    const request = new Request('http://localhost:3000/api/v1/datasets/unknown-ds/root-cause');
    const response = await getRootCause(request as unknown as Parameters<typeof getRootCause>[0], { params: Promise.resolve({ id: 'unknown-ds' }) });
    expect(response.status).toBe(404);

    const body = await response.json();
    expect(body.error.code).toBe('DATASET_NOT_FOUND');
  });

  it('returns 200 with complete root cause investigation summary for valid dataset', async () => {
    const datasetId = 'ds-root-cause-test';
    const testDataset: NormalizedDataset = {
      datasetId,
      inputHash: 'hash-test',
      scenario: 'procurement',
      schemaVersion: '2',
      cases: [
        {
          caseId: 'C-01',
          openedAtMs: 1000,
          status: 'Completed',
          routeAuthorization: 'Standard',
          priority: 'High',
          complexity: 'Simple',
          channel: 'Web',
          site: 'HQ',
        },
        {
          caseId: 'C-02',
          openedAtMs: 2000,
          status: 'Completed',
          routeAuthorization: 'Standard',
          priority: 'Low',
          complexity: 'Complex',
          channel: 'Email',
          site: 'Remote',
        },
      ],
      sop: [
        { route: 'Standard', sequence: 1, activity: 'Submit', control: 'Required' },
        { route: 'Standard', sequence: 2, activity: 'Approve', control: 'Required' },
      ],
      events: [
        { eventId: 'E-01', caseId: 'C-01', activity: 'Submit', lifecycle: 'Start', tsMs: 1000, sourceRow: 2, stepInstance: 'Submit-1', actorId: 'A1', department: 'Procurement', system: 'Portal' },
        { eventId: 'E-02', caseId: 'C-01', activity: 'Submit', lifecycle: 'Complete', tsMs: 2000, sourceRow: 3, stepInstance: 'Submit-1', actorId: 'A1', department: 'Procurement', system: 'Portal' },
        { eventId: 'E-03', caseId: 'C-01', activity: 'Approve', lifecycle: 'Start', tsMs: 3000, sourceRow: 4, stepInstance: 'Approve-1', actorId: 'A2', department: 'Finance', system: 'ERP' },
        { eventId: 'E-04', caseId: 'C-01', activity: 'Approve', lifecycle: 'Complete', tsMs: 4000, sourceRow: 5, stepInstance: 'Approve-1', actorId: 'A2', department: 'Finance', system: 'ERP' },
      ],
      policies: [],
      employees: [],
      sourceRecords: [],
      issues: [],
    };

    const testSnapshot: Snapshot = {
      datasetId,
      inputHash: 'hash-test',
      engineVersion: '0.2.0',
      cases: [
        {
          caseId: 'C-01',
          route: 'Standard',
          status: 'completed',
          dataQuality: 'complete',
          flags: [],
          evidenceIds: ['E-01', 'E-02', 'E-03', 'E-04'],
          elapsedMin: 60,
          elapsedKind: 'final',
          longestWait: {
            activity: 'Approve',
            stepKey: 'Approve-1',
            minutes: 10,
            eventIds: ['E-03'],
          },
          activities: [
            {
              key: 'Submit-1',
              name: 'Submit',
              startMs: 1000,
              endMs: 2000,
              waitMin: 0,
              processMin: 16.67,
              startEventId: 'E-01',
              endEventId: 'E-02',
              flags: [],
            },
            {
              key: 'Approve-1',
              name: 'Approve',
              startMs: 3000,
              endMs: 4000,
              waitMin: 16.67,
              processMin: 16.67,
              startEventId: 'E-03',
              endEventId: 'E-04',
              flags: [],
            },
          ],
          path: ['Submit', 'Approve'],
          completedPath: ['Submit', 'Approve'],
        },
        {
          caseId: 'C-02',
          route: 'Standard',
          status: 'completed',
          dataQuality: 'complete',
          flags: [],
          evidenceIds: [],
          elapsedMin: 15,
          elapsedKind: 'final',
          longestWait: null,
          activities: [],
          path: ['Submit'],
          completedPath: ['Submit'],
        },
      ],
      findings: [],
    };

    defaultDatasetService.saveDatasetAtomic(testDataset, testSnapshot);

    const request = new Request(`http://localhost:3000/api/v1/datasets/${datasetId}/root-cause`);
    const response = await getRootCause(request as unknown as Parameters<typeof getRootCause>[0], { params: Promise.resolve({ id: datasetId }) });

    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('meta');
    expect(body.meta.datasetId).toBe(datasetId);
    expect(body.data.totalCasesAnalyzed).toBe(2);
    expect(body.data).toHaveProperty('hypotheses');
    expect(body.data).toHaveProperty('handoffReport');
    expect(body.data).toHaveProperty('cohortComparisons');
  });

  it('supports canonical cohort filters via query parameters', async () => {
    const datasetId = 'ds-cohort-filter-test';
    const testDataset: NormalizedDataset = {
      datasetId,
      inputHash: 'hash-test-2',
      scenario: 'procurement',
      schemaVersion: '2',
      cases: [
        { caseId: 'C-01', openedAtMs: 1000, status: 'Completed', routeAuthorization: 'Standard', priority: 'High', complexity: 'Simple', channel: 'Web', site: 'HQ' },
        { caseId: 'C-02', openedAtMs: 2000, status: 'Completed', routeAuthorization: 'Standard', priority: 'Low', complexity: 'Complex', channel: 'Email', site: 'Remote' },
      ],
      sop: [],
      events: [],
      policies: [],
      employees: [],
      sourceRecords: [],
      issues: [],
    };

    const testSnapshot: Snapshot = {
      datasetId,
      inputHash: 'hash-test-2',
      engineVersion: '0.2.0',
      cases: [
        { caseId: 'C-01', route: 'Standard', status: 'completed', dataQuality: 'complete', flags: [], evidenceIds: [], elapsedMin: 60, elapsedKind: 'final', longestWait: null, activities: [], path: [], completedPath: [] },
        { caseId: 'C-02', route: 'Standard', status: 'completed', dataQuality: 'complete', flags: [], evidenceIds: [], elapsedMin: 15, elapsedKind: 'final', longestWait: null, activities: [], path: [], completedPath: [] },
      ],
      findings: [],
    };

    defaultDatasetService.saveDatasetAtomic(testDataset, testSnapshot);

    const request = new Request(`http://localhost:3000/api/v1/datasets/${datasetId}/root-cause?priority=High`);
    const response = await getRootCause(request as unknown as Parameters<typeof getRootCause>[0], { params: Promise.resolve({ id: datasetId }) });

    expect(response.status).toBe(200);
    const body = await response.json();
    // Only 1 case matches priority=High
    expect(body.data.totalCasesAnalyzed).toBe(1);
  });

  it('rejects repeated query parameters with 400 INVALID_FILTER', async () => {
    const datasetId = 'ds-repeat-test';
    defaultDatasetService.saveDatasetAtomic(
      { datasetId, inputHash: 'h', scenario: 'procurement', schemaVersion: '2', cases: [], sop: [], events: [], policies: [], employees: [], sourceRecords: [], issues: [] },
      { datasetId, inputHash: 'h', engineVersion: '0.2.0', cases: [], findings: [] }
    );

    const request = new Request(`http://localhost:3000/api/v1/datasets/${datasetId}/root-cause?priority=High&priority=Low`);
    const response = await getRootCause(request as unknown as Parameters<typeof getRootCause>[0], { params: Promise.resolve({ id: datasetId }) });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_FILTER');
  });
});
