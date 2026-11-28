import { describe, expect, it } from 'vitest';
import type { CaseResult } from '../../../src/contracts';
import { simulateReduceWait } from '../../../src/intelligence/simulation';

const makeCase = (id: string, wait: number, elapsed = 20): CaseResult => ({ caseId: id, path: ['A'], completedPath: ['A'], activities: [{ key: id, name: 'Approval', startMs: 1, endMs: 2, waitMin: wait, processMin: 1, startEventId: `s-${id}`, endEventId: `e-${id}`, flags: [] }], status: 'Completed', elapsedMin: elapsed, elapsedKind: 'final', longestWait: null, route: 'Standard', flags: [], evidenceIds: [`ev-${id}`], dataQuality: 'complete' });

describe('AR-05 case-level simulation', () => {
  it('projects a bounded wait reduction without mutating source cases', () => { const source = makeCase('C1', 10); const result = simulateReduceWait([source], { activity: 'Approval', fraction: 0.4 }); expect(result.eligibleCaseCount).toBe(1); expect(result.cases[0].projectedElapsedMin).toBe(16); expect(result.waitSavedMin).toBe(4); expect(source.activities[0].waitMin).toBe(10); });
  it('zero intervention is identity', () => { const result = simulateReduceWait([makeCase('C1', 10)], { activity: 'Approval', fraction: 0 }); expect(result.cases[0].projectedElapsedMin).toBe(20); expect(result.waitSavedMin).toBe(0); });
  it('rejects invalid bounds and ineligible evidence', () => { expect(() => simulateReduceWait([makeCase('C1', 10)], { activity: 'Approval', fraction: 1.1 })).toThrow(); const partial = { ...makeCase('C2', 10), dataQuality: 'partial' as const }; expect(simulateReduceWait([partial], { activity: 'Approval', fraction: 0.5 }).rejectedCaseCount).toBe(1); });
});
