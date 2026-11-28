import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { GET as getRisk } from '../../../src/app/api/v1/datasets/[id]/risk/route';
import { GET as getReplay } from '../../../src/app/api/v1/datasets/[id]/replay/route';
import { riskResponseSchema, replaySnapshotSchema, replayTimelineSchema } from '../../../src/contracts';

describe('Risk & Replay REST API Routes Contract', () => {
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

  function seedTestDataset(datasetId = 'ds-risk-replay') {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId,
        inputHash: 'hash-risk-replay',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: [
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
          {
            caseId: 'CASE-2',
            openedAtMs: 2000,
            status: 'In progress',
            routeAuthorization: 'Standard',
            priority: 'Low',
            complexity: 'Complex',
            channel: 'Email',
            site: 'US-West',
          },
        ],
        events: [
          {
            eventId: 'ev-1',
            caseId: 'CASE-1',
            activity: 'Intake',
            lifecycle: 'Start',
            tsMs: 1200,
            actorId: 'u1',
            department: 'Ops',
            system: 'Sys1',
            stepInstance: 's1',
            sourceRow: 1,
          },
          {
            eventId: 'ev-2',
            caseId: 'CASE-1',
            activity: 'Intake',
            lifecycle: 'Complete',
            tsMs: 1500,
            actorId: 'u1',
            department: 'Ops',
            system: 'Sys1',
            stepInstance: 's1',
            sourceRow: 2,
          },
          {
            eventId: 'ev-3',
            caseId: 'CASE-2',
            activity: 'Review',
            lifecycle: 'Start',
            tsMs: 2500,
            actorId: 'u2',
            department: 'Ops',
            system: 'Sys1',
            stepInstance: 's2',
            sourceRow: 3,
          },
        ],
        sop: [
          { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
          { route: 'Standard', sequence: 2, activity: 'Review', control: 'Mandatory' },
        ],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId,
        inputHash: 'hash-risk-replay',
        engineVersion: '0.2.0',
        cases: [],
        findings: [],
      }
    );
  }

  describe('GET /api/v1/datasets/:id/risk', () => {
    it('returns 400 when asOfMs query param is missing', async () => {
      seedTestDataset('ds-risk-1');
      const request = new Request('http://localhost:3000/api/v1/datasets/ds-risk-1/risk');
      const response = await getRisk(request, { params: Promise.resolve({ id: 'ds-risk-1' }) });
      expect(response.status).toBe(400);

      const body = await response.json();
      expect(body.error.code).toBe('MALFORMED_REQUEST');
      expect(body.error.message).toContain('asOfMs');
    });

    it('returns 400 when asOfMs is non-numeric', async () => {
      seedTestDataset('ds-risk-1');
      const request = new Request('http://localhost:3000/api/v1/datasets/ds-risk-1/risk?asOfMs=abc');
      const response = await getRisk(request, { params: Promise.resolve({ id: 'ds-risk-1' }) });
      expect(response.status).toBe(400);

      const body = await response.json();
      expect(body.error.code).toBe('MALFORMED_REQUEST');
    });

    it('returns 404 when dataset is not found', async () => {
      const request = new Request('http://localhost:3000/api/v1/datasets/unknown-ds/risk?asOfMs=5000');
      const response = await getRisk(request, { params: Promise.resolve({ id: 'unknown-ds' }) });
      expect(response.status).toBe(404);

      const body = await response.json();
      expect(body.error.code).toBe('DATASET_NOT_FOUND');
    });

    it('returns 200 with valid RiskResponse conforming to canonical schema', async () => {
      seedTestDataset('ds-risk-1');
      const request = new Request('http://localhost:3000/api/v1/datasets/ds-risk-1/risk?asOfMs=3000');
      const response = await getRisk(request, { params: Promise.resolve({ id: 'ds-risk-1' }) });
      expect(response.status).toBe(200);

      const body = await response.json();
      expect(body).toHaveProperty('data');
      expect(body).toHaveProperty('meta');
      expect(body.meta.datasetId).toBe('ds-risk-1');

      const parsed = riskResponseSchema.safeParse(body.data);
      expect(parsed.success).toBe(true);
      expect(body.data.asOfMs).toBe(3000);
      expect(body.data.trainingCutoffMs).toBe(3000);
      expect(Array.isArray(body.data.risks)).toBe(true);
    });
  });

  describe('GET /api/v1/datasets/:id/replay', () => {
    it('returns 404 when dataset is not found', async () => {
      const request = new Request('http://localhost:3000/api/v1/datasets/unknown-ds/replay');
      const response = await getReplay(request, { params: Promise.resolve({ id: 'unknown-ds' }) });
      expect(response.status).toBe(404);

      const body = await response.json();
      expect(body.error.code).toBe('DATASET_NOT_FOUND');
    });

    it('returns 200 with ReplayTimeline when cursor is omitted', async () => {
      seedTestDataset('ds-replay-1');
      const request = new Request('http://localhost:3000/api/v1/datasets/ds-replay-1/replay');
      const response = await getReplay(request, { params: Promise.resolve({ id: 'ds-replay-1' }) });
      expect(response.status).toBe(200);

      const body = await response.json();
      expect(body).toHaveProperty('data');
      expect(body).toHaveProperty('meta');
      expect(body.meta.datasetId).toBe('ds-replay-1');

      const parsed = replayTimelineSchema.safeParse(body.data);
      expect(parsed.success).toBe(true);
      expect(body.data.datasetId).toBe('ds-replay-1');
      expect(Array.isArray(body.data.entries)).toBe(true);
      expect(body.data.entries.length).toBeGreaterThan(0);
    });

    it('returns 400 when cursor is invalid non-numeric string', async () => {
      seedTestDataset('ds-replay-1');
      const request = new Request('http://localhost:3000/api/v1/datasets/ds-replay-1/replay?cursor=invalid');
      const response = await getReplay(request, { params: Promise.resolve({ id: 'ds-replay-1' }) });
      expect(response.status).toBe(400);

      const body = await response.json();
      expect(body.error.code).toBe('MALFORMED_REQUEST');
    });

    it('returns 200 with ReplaySnapshot conforming to canonical schema when cursor is supplied', async () => {
      seedTestDataset('ds-replay-1');
      const request = new Request('http://localhost:3000/api/v1/datasets/ds-replay-1/replay?cursor=2000');
      const response = await getReplay(request, { params: Promise.resolve({ id: 'ds-replay-1' }) });
      expect(response.status).toBe(200);

      const body = await response.json();
      expect(body).toHaveProperty('data');
      expect(body).toHaveProperty('meta');
      expect(body.meta.datasetId).toBe('ds-replay-1');

      const parsed = replaySnapshotSchema.safeParse(body.data);
      expect(parsed.success).toBe(true);
      expect(body.data.datasetId).toBe('ds-replay-1');
      expect(body.data.asOfMs).toBe(2000);
      expect(body.data.counts).toHaveProperty('waiting');
      expect(body.data.counts).toHaveProperty('processing');
      expect(body.data.counts).toHaveProperty('completed');
      expect(body.data.counts).toHaveProperty('unknown');
      expect(Array.isArray(body.data.cases)).toBe(true);
      expect(Array.isArray(body.data.risks)).toBe(true);
    });
  });
});
