import { describe, it, expect } from 'vitest';
import {
  buildBenchmarkExport,
  serializeBenchmarkCsv,
  escapeCsvField,
  type BenchmarkRow,
  type DatasetSnapshotInput,
} from '../../../src/core/benchmark';
import {
  handleDatasetExport,
  type ExportDatasetService,
} from '../../../src/server/export';

describe('Benchmark Result Engine & Safe Export', () => {
  const sampleSnapshot: DatasetSnapshotInput = {
    metadata: {
      datasetId: 'dataset-procurement-01',
      schemaVersion: '1',
      engineVersion: '0.2.0',
      inputHash: 'hash-abc-123',
      timingPolicy: 'P1:pair_step_instance;P2:wait_opened_at_and_prior_completion',
    },
    dataset: {
      datasetId: 'dataset-procurement-01',
      cases: [
        {
          caseId: 'CASE-002',
          openedAtMs: 1700000000000,
          status: 'Completed',
          routeAuthorization: 'Standard',
          priority: 'High',
          complexity: 'Simple',
          channel: 'Web',
          site: 'Bengaluru',
        },
        {
          caseId: 'CASE-001',
          openedAtMs: 1700000000000,
          status: 'Completed',
          routeAuthorization: 'Approved',
          priority: 'Medium',
          complexity: 'Medium',
          channel: 'Email',
          site: 'Pune',
        },
        {
          caseId: 'CASE-003',
          openedAtMs: 1700000000000,
          status: 'In progress',
          routeAuthorization: 'Standard',
          priority: 'Low',
          complexity: 'Complex',
          channel: 'Web',
          site: 'Bengaluru',
        },
      ],
    },
    snapshot: {
      datasetId: 'dataset-procurement-01',
      inputHash: 'hash-abc-123',
      engineVersion: '0.2.0',
      cases: [
        {
          caseId: 'CASE-002',
          path: ['Request', 'Budget review', 'Payment'],
          completedPath: ['Request', 'Budget review', 'Payment'],
          activities: [],
          status: 'Completed',
          elapsedMin: 120.456789,
          elapsedKind: 'final',
          longestWait: {
            activity: 'Budget review',
            stepKey: '2',
            minutes: 45.123456,
            eventIds: ['E-201', 'E-202'],
          },
          route: 'STANDARD_ROUTE',
          flags: ['STANDARD_PATH'],
          evidenceIds: ['E-201', 'E-202', 'E-203'],
          dataQuality: 'complete',
        },
        {
          caseId: 'CASE-001',
          path: ['Request', 'Framework supplier order', 'Payment approval', 'Payment'],
          completedPath: ['Request', 'Framework supplier order', 'Payment approval', 'Payment'],
          activities: [],
          status: 'Completed',
          elapsedMin: 85.5,
          elapsedKind: 'final',
          longestWait: {
            activity: 'Payment approval',
            stepKey: '3',
            minutes: 30.0,
            eventIds: ['E-103', 'E-104'],
          },
          route: 'APPROVED_ALTERNATIVE',
          flags: ['APPROVED_ALTERNATIVE'],
          evidenceIds: ['E-101', 'E-102', 'E-103', 'E-104'],
          dataQuality: 'complete',
        },
        {
          caseId: 'CASE-003',
          path: ['Request', 'Budget review'],
          completedPath: ['Request'],
          activities: [],
          status: 'In progress',
          elapsedMin: null, // unknown duration
          elapsedKind: 'observed',
          longestWait: null, // no completed wait
          route: 'UNKNOWN_ROUTE',
          flags: ['INCOMPLETE'],
          evidenceIds: ['E-301'],
          dataQuality: 'partial',
        },
      ],
    },
  };

  describe('1. Transformation & Determinism', () => {
    it('sorts cases deterministically by case ID regardless of input order', () => {
      const exp = buildBenchmarkExport(sampleSnapshot);
      expect(exp.rows.map((r) => r.case_id)).toEqual(['CASE-001', 'CASE-002', 'CASE-003']);
    });

    it('preserves full numeric precision without rounding', () => {
      const exp = buildBenchmarkExport(sampleSnapshot);
      const case2 = exp.rows.find((r) => r.case_id === 'CASE-002');
      expect(case2?.elapsed_min).toBe(120.456789);
      expect(case2?.longest_wait_min).toBe(45.123456);
    });

    it('keeps unknown values as null and never converts them to zero', () => {
      const exp = buildBenchmarkExport(sampleSnapshot);
      const case3 = exp.rows.find((r) => r.case_id === 'CASE-003');
      expect(case3?.elapsed_min).toBeNull();
      expect(case3?.longest_wait_min).toBeNull();
      expect(case3?.longest_wait_activity).toBeNull();
      expect(case3?.longest_wait_step).toBeNull();
    });

    it('preserves measured zero as number 0, not null', () => {
      const zeroSnapshot: DatasetSnapshotInput = {
        metadata: { datasetId: 'ds-zero' },
        snapshot: {
          cases: [
            {
              caseId: 'CASE-Z',
              path: ['A'],
              completedPath: ['A'],
              activities: [],
              status: 'Completed',
              elapsedMin: 0,
              elapsedKind: 'final',
              longestWait: {
                activity: 'A',
                stepKey: '1',
                minutes: 0,
                eventIds: ['E-1'],
              },
              route: 'STANDARD',
              flags: ['STANDARD_PATH'],
              evidenceIds: ['E-1'],
              dataQuality: 'complete',
            },
          ],
        },
      };
      const exp = buildBenchmarkExport(zeroSnapshot);
      expect(exp.rows[0].elapsed_min).toBe(0);
      expect(exp.rows[0].longest_wait_min).toBe(0);
    });

    it('preserves all required flags and evidence IDs', () => {
      const exp = buildBenchmarkExport(sampleSnapshot);
      const case1 = exp.rows.find((r) => r.case_id === 'CASE-001');
      expect(case1?.deviation_flags).toEqual(['APPROVED_ALTERNATIVE']);
      expect(case1?.evidence_ids).toEqual(['E-101', 'E-102', 'E-103', 'E-104']);
      expect(case1?.ordered_path).toEqual([
        'Request',
        'Framework supplier order',
        'Payment approval',
        'Payment',
      ]);
      expect(case1?.completed_path).toEqual([
        'Request',
        'Framework supplier order',
        'Payment approval',
        'Payment',
      ]);
    });

    it('produces identical output for identical snapshots (pure determinism)', () => {
      const run1 = buildBenchmarkExport(sampleSnapshot);
      const run2 = buildBenchmarkExport(sampleSnapshot);
      expect(run1).toEqual(run2);
    });
  });

  describe('2. Safe CSV Export & Formula Injection Protection', () => {
    it('escapes standard CSV fields with commas, quotes, and newlines', () => {
      expect(escapeCsvField('Simple text')).toBe('Simple text');
      expect(escapeCsvField('Text, with comma')).toBe('"Text, with comma"');
      expect(escapeCsvField('Text with "quotes"')).toBe('"Text with ""quotes"""');
      expect(escapeCsvField('Multi\nLine')).toBe('"Multi\nLine"');
      expect(escapeCsvField('Carriage\rReturn')).toBe('"Carriage\rReturn"');
    });

    it('handles null and undefined as blank empty string', () => {
      expect(escapeCsvField(null)).toBe('');
      expect(escapeCsvField(undefined)).toBe('');
    });

    it('preserves numbers including negative and zero', () => {
      expect(escapeCsvField(0)).toBe('0');
      expect(escapeCsvField(123.456)).toBe('123.456');
      expect(escapeCsvField(-15.2)).toBe('-15.2');
    });

    it('protects against formula injection triggers: =, +, -, @', () => {
      // Basic formulas
      expect(escapeCsvField('=1+1')).toBe("'=1+1");
      expect(escapeCsvField('@SUM(A1:B10)')).toBe("'@SUM(A1:B10)");
      expect(escapeCsvField('@SUM(A1,B10)')).toBe('"\'@SUM(A1,B10)"'); // contains comma, so quoted
      expect(escapeCsvField('+cmd|calc')).toBe("'+cmd|calc");
      expect(escapeCsvField('-cmd|calc')).toBe("'-cmd|calc");
      expect(escapeCsvField('-2+3+cmd')).toBe("'-2+3+cmd");

      // Leading whitespace / control character bypass attempts
      expect(escapeCsvField('   =1+1')).toBe("'   =1+1");
      expect(escapeCsvField('\t+calc')).toBe('"\'\t+calc"');
      expect(escapeCsvField('\r-calc')).toBe('"\'\r-calc"');
      expect(escapeCsvField('\n=cmd')).toBe('"\'\n=cmd"');
    });

    it('preserves legitimate numeric strings starting with + or -', () => {
      expect(escapeCsvField('-123')).toBe('-123');
      expect(escapeCsvField('+45.67')).toBe('+45.67');
      expect(escapeCsvField('-0.005')).toBe('-0.005');
    });

    it('neutralizes non-numeric strings starting with + or -', () => {
      expect(escapeCsvField('+123-abc')).toBe("'+123-abc");
      expect(escapeCsvField('-1+2')).toBe("'-1+2");
      expect(escapeCsvField('+')).toBe("'+");
      expect(escapeCsvField('-')).toBe("'-");
    });

    it('supports full Unicode characters', () => {
      const unicodeString = 'Case-ケース-₹1000-Événement-✅';
      expect(escapeCsvField(unicodeString)).toBe(unicodeString);
    });

    it('serializes array fields to valid JSON and quotes them for CSV', () => {
      const arr = ['Step 1', 'Step "2"', 'Step, 3'];
      const escaped = escapeCsvField(arr);
      expect(escaped).toBe('"[""Step 1"",""Step \\""2\\"""",""Step, 3""]"');
      // When parsed from CSV, it yields valid JSON array
      const rawCsvUnescaped = escaped.slice(1, -1).replace(/""/g, '"');
      expect(JSON.parse(rawCsvUnescaped)).toEqual(arr);
    });

    it('produces complete safe CSV string with correct headers', () => {
      const exp = buildBenchmarkExport(sampleSnapshot);
      const csv = serializeBenchmarkCsv(exp);

      const lines = csv.split('\r\n').filter((l) => l.length > 0);
      expect(lines[0]).toBe(
        'dataset_id,case_id,case_status,ordered_path,completed_path,elapsed_min,elapsed_kind,longest_wait_activity,longest_wait_min,longest_wait_step,route,deviation_flags,evidence_ids,data_quality'
      );
      expect(lines).toHaveLength(4); // header + 3 cases
    });

    it('handles empty export gracefully with header only', () => {
      const emptySnapshot: DatasetSnapshotInput = {
        metadata: { datasetId: 'empty-ds' },
        snapshot: { cases: [] },
      };
      const exp = buildBenchmarkExport(emptySnapshot);
      const csv = serializeBenchmarkCsv(exp);
      const lines = csv.split('\r\n').filter((l) => l.length > 0);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toBe(
        'dataset_id,case_id,case_status,ordered_path,completed_path,elapsed_min,elapsed_kind,longest_wait_activity,longest_wait_min,longest_wait_step,route,deviation_flags,evidence_ids,data_quality'
      );
    });
  });

  describe('3. Cohort Filtering & Reconciliation', () => {
    it('filters cases by status', () => {
      const exp = buildBenchmarkExport(sampleSnapshot, { status: 'In progress' });
      expect(exp.rows).toHaveLength(1);
      expect(exp.rows[0].case_id).toBe('CASE-003');
    });

    it('filters cases by priority and complexity', () => {
      const exp = buildBenchmarkExport(sampleSnapshot, { priority: 'High', complexity: 'Simple' });
      expect(exp.rows).toHaveLength(1);
      expect(exp.rows[0].case_id).toBe('CASE-002');
    });

    it('filters cases by site and channel', () => {
      const exp = buildBenchmarkExport(sampleSnapshot, { site: 'Pune', channel: 'Email' });
      expect(exp.rows).toHaveLength(1);
      expect(exp.rows[0].case_id).toBe('CASE-001');
    });

    it('filters cases by substring search (case-insensitive q)', () => {
      const exp = buildBenchmarkExport(sampleSnapshot, { q: 'case-001' });
      expect(exp.rows).toHaveLength(1);
      expect(exp.rows[0].case_id).toBe('CASE-001');
    });

    it('filters cases by exact variant JSON string', () => {
      const variant = JSON.stringify(['Request', 'Budget review', 'Payment']);
      const exp = buildBenchmarkExport(sampleSnapshot, { variant });
      expect(exp.rows).toHaveLength(1);
      expect(exp.rows[0].case_id).toBe('CASE-002');
    });

    it('returns empty array when filter matches no cases', () => {
      const exp = buildBenchmarkExport(sampleSnapshot, { q: 'NON_EXISTENT' });
      expect(exp.rows).toHaveLength(0);
      expect(exp.metadata.filter).toEqual({ q: 'NON_EXISTENT' });
    });
  });

  describe('4. Export API Route Handler & Security', () => {
    const mockService: ExportDatasetService = {
      async getDatasetSnapshot(id: string) {
        if (id === 'dataset-procurement-01') return sampleSnapshot;
        return null;
      },
    };

    it('exports CSV with correct content type and attachment headers', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/dataset-procurement-01/export?format=csv');
      const response = await handleDatasetExport('dataset-procurement-01', url, mockService);

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
      expect(response.headers.get('Content-Disposition')).toContain('attachment; filename="benchmark-dataset-procurement-01.csv"');

      const text = await response.text();
      expect(text).toContain('dataset_id,case_id');
      expect(text).toContain('CASE-001');
      expect(text).toContain('CASE-002');
    });

    it('exports JSON with metadata and attachment header', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/dataset-procurement-01/export?format=json');
      const response = await handleDatasetExport('dataset-procurement-01', url, mockService);

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
      expect(response.headers.get('Content-Disposition')).toContain('attachment; filename="benchmark-dataset-procurement-01.json"');

      const body = await response.json();
      expect(body.data).toBeDefined();
      expect(body.data.rows).toHaveLength(3);
      expect(body.data.metadata.datasetId).toBe('dataset-procurement-01');
      expect(body.meta.datasetId).toBe('dataset-procurement-01');
    });

    it('rejects unsupported format with 400', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/dataset-procurement-01/export?format=xml');
      const response = await handleDatasetExport('dataset-procurement-01', url, mockService);

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe('INVALID_QUERY_PARAMETERS');
    });

    it('rejects pagination parameters with 400 to prevent partial table export', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/dataset-procurement-01/export?page=1&pageSize=25');
      const response = await handleDatasetExport('dataset-procurement-01', url, mockService);

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe('PAGINATION_NOT_SUPPORTED');
    });

    it('rejects unknown query parameters with 400', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/dataset-procurement-01/export?unsupportedParam=true');
      const response = await handleDatasetExport('dataset-procurement-01', url, mockService);

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe('INVALID_QUERY_PARAMETERS');
    });

    it('returns 404 for unknown dataset', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/unknown-ds/export?format=json');
      const response = await handleDatasetExport('unknown-ds', url, mockService);

      expect(response.status).toBe(404);
      const body = await response.json();
      expect(body.error.code).toBe('DATASET_NOT_FOUND');
    });

    it('rejects malformed dataset IDs', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/..%2Fsecrets/export');
      const response = await handleDatasetExport('../secrets', url, mockService);

      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error.code).toBe('MALFORMED_DATASET_ID');
    });

    it('enforces dataset isolation: never exposes another dataset records', async () => {
      const otherSnapshot: DatasetSnapshotInput = {
        metadata: { datasetId: 'dataset-other' },
        snapshot: {
          cases: [
            {
              caseId: 'OTHER-CASE-999',
              path: ['OtherStep'],
              completedPath: ['OtherStep'],
              activities: [],
              status: 'Completed',
              elapsedMin: 10,
              elapsedKind: 'final',
              longestWait: null,
              route: 'OTHER',
              flags: ['STANDARD_PATH'],
              evidenceIds: ['E-999'],
              dataQuality: 'complete',
            },
          ],
        },
      };

      const multiService: ExportDatasetService = {
        async getDatasetSnapshot(id: string) {
          if (id === 'dataset-1') return sampleSnapshot;
          if (id === 'dataset-2') return otherSnapshot;
          return null;
        },
      };

      const url1 = new URL('http://localhost:3000/api/v1/datasets/dataset-1/export?format=json');
      const res1 = await handleDatasetExport('dataset-1', url1, multiService);
      const body1 = (await res1.json()) as { data: { rows: BenchmarkRow[] } };

      expect(body1.data.rows.every((r) => r.dataset_id === 'dataset-procurement-01')).toBe(true);
      expect(body1.data.rows.some((r) => r.case_id === 'OTHER-CASE-999')).toBe(false);
    });

    it('applies filters to export identically to case-list query semantics', async () => {
      const url = new URL('http://localhost:3000/api/v1/datasets/dataset-procurement-01/export?format=json&status=Completed');
      const response = await handleDatasetExport('dataset-procurement-01', url, mockService);

      expect(response.status).toBe(200);
      const body = (await response.json()) as { data: { rows: BenchmarkRow[] } };
      expect(body.data.rows).toHaveLength(2);
      expect(body.data.rows.map((r) => r.case_id)).toEqual(['CASE-001', 'CASE-002']);
    });
  });
});
