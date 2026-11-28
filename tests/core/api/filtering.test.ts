import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult } from '../../../src/contracts';
import { extractCohortFilter, filterCases } from '../../../src/server/datasets/filters';

describe('Deterministic Case Filtering and Pagination (T14)', () => {
  const mockCases: CaseResult[] = [
    {
      caseId: 'CASE-001',
      path: ['Start', 'Approval', 'Complete'],
      completedPath: ['Start', 'Approval', 'Complete'],
      activities: [{ key: 'k1', name: 'Approval', startMs: 100, endMs: 200, waitMin: 1, processMin: 1, startEventId: 'e1', endEventId: 'e2', flags: [] }],
      status: 'Completed',
      elapsedMin: 10,
      elapsedKind: 'final',
      longestWait: null,
      route: 'Standard',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['e1', 'e2'],
      dataQuality: 'complete',
    },
    {
      caseId: 'CASE-002',
      path: ['Start', 'Manual Review', 'Complete'],
      completedPath: ['Start', 'Manual Review', 'Complete'],
      activities: [{ key: 'k2', name: 'Manual Review', startMs: 200, endMs: 400, waitMin: 2, processMin: 2, startEventId: 'e3', endEventId: 'e4', flags: [] }],
      status: 'In progress',
      elapsedMin: 25,
      elapsedKind: 'observed',
      longestWait: null,
      route: 'Alternative',
      flags: ['UNAUTHORIZED_ALTERNATIVE'],
      evidenceIds: ['e3', 'e4'],
      dataQuality: 'complete',
    },
    {
      caseId: 'CASE-003',
      path: ['Start', 'Approval', 'Complete'],
      completedPath: ['Start', 'Approval', 'Complete'],
      activities: [{ key: 'k3', name: 'Approval', startMs: 300, endMs: 500, waitMin: 1, processMin: 2, startEventId: 'e5', endEventId: 'e6', flags: [] }],
      status: 'Completed',
      elapsedMin: 12,
      elapsedKind: 'final',
      longestWait: null,
      route: 'Standard',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['e5', 'e6'],
      dataQuality: 'complete',
    },
  ];

  const mockInputs = new Map<string, CaseInput>([
    ['CASE-001', { caseId: 'CASE-001', openedAtMs: 100, status: 'Completed', routeAuthorization: 'Auth', priority: 'High', complexity: 'Low', channel: 'Web', site: 'US-East' }],
    ['CASE-002', { caseId: 'CASE-002', openedAtMs: 200, status: 'In progress', routeAuthorization: 'None', priority: 'Low', complexity: 'High', channel: 'Email', site: 'EU-West' }],
    ['CASE-003', { caseId: 'CASE-003', openedAtMs: 300, status: 'Completed', routeAuthorization: 'Auth', priority: 'High', complexity: 'Low', channel: 'Web', site: 'US-East' }],
  ]);

  it('filters by status accurately', () => {
    const result = filterCases(mockCases, mockInputs, { status: 'Completed', page: 1, pageSize: 25 });
    expect(result.total).toBe(2);
    expect(result.rows.map((c) => c.caseId)).toEqual(['CASE-001', 'CASE-003']);
  });

  it('filters by input metadata (priority, complexity, site, channel)', () => {
    const highPriority = filterCases(mockCases, mockInputs, { priority: 'High', page: 1, pageSize: 25 });
    expect(highPriority.total).toBe(2);
    expect(highPriority.rows.map((c) => c.caseId)).toEqual(['CASE-001', 'CASE-003']);

    const emailChannel = filterCases(mockCases, mockInputs, { channel: 'Email', page: 1, pageSize: 25 });
    expect(emailChannel.total).toBe(1);
    expect(emailChannel.rows[0].caseId).toBe('CASE-002');
  });

  it('filters by variant path', () => {
    const variantResult = filterCases(mockCases, mockInputs, { variant: 'Start -> Manual Review -> Complete', page: 1, pageSize: 25 });
    expect(variantResult.total).toBe(1);
    expect(variantResult.rows[0].caseId).toBe('CASE-002');
  });

  it('filters by text search query q across ID, route, and activities', () => {
    const queryId = filterCases(mockCases, mockInputs, { q: 'CASE-002', page: 1, pageSize: 25 });
    expect(queryId.total).toBe(1);
    expect(queryId.rows[0].caseId).toBe('CASE-002');

    const queryActivity = filterCases(mockCases, mockInputs, { q: 'manual review', page: 1, pageSize: 25 });
    expect(queryActivity.total).toBe(1);
    expect(queryActivity.rows[0].caseId).toBe('CASE-002');
  });

  it('paginates deterministically without computing global stats from sliced results', () => {
    const page1 = filterCases(mockCases, mockInputs, { page: 1, pageSize: 2 });
    expect(page1.total).toBe(3); // Total matching before slicing
    expect(page1.rows.length).toBe(2);
    expect(page1.rows.map((c) => c.caseId)).toEqual(['CASE-001', 'CASE-002']);

    const page2 = filterCases(mockCases, mockInputs, { page: 2, pageSize: 2 });
    expect(page2.total).toBe(3);
    expect(page2.rows.length).toBe(1);
    expect(page2.rows.map((c) => c.caseId)).toEqual(['CASE-003']);
  });

  it('extracts cohort filter omitting page and pageSize for analytical consumers', () => {
    const cohort = extractCohortFilter({ status: 'Completed', priority: 'High', page: 2, pageSize: 50 });
    expect(cohort).toEqual({ status: 'Completed', priority: 'High' });
  });
});
