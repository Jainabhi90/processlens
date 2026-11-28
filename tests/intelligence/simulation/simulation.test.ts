import { describe, expect, it } from 'vitest';
import type { CaseResult } from '../../../src/contracts';
import {
  simulateReduceWait,
  simulateInterventions,
  validateReduceWaitIntervention,
} from '../../../src/intelligence/simulation';

const makeCase = (
  id: string,
  wait: number,
  elapsed = 20,
  flags: string[] = [],
  dataQuality: 'complete' | 'partial' | 'invalid' = 'complete'
): CaseResult => ({
  caseId: id,
  path: ['A'],
  completedPath: ['A'],
  activities: [
    {
      key: id,
      name: 'Approval',
      startMs: 1000,
      endMs: 2000,
      waitMin: wait,
      processMin: 1,
      startEventId: `s-${id}`,
      endEventId: `e-${id}`,
      flags: [],
    },
  ],
  status: 'Completed',
  elapsedMin: elapsed,
  elapsedKind: 'final',
  longestWait: null,
  route: 'Standard',
  flags: [...flags],
  evidenceIds: [`ev-${id}`],
  dataQuality,
});

describe('AR-05 case-level simulation', () => {
  it('1. projects a bounded wait reduction without mutating source cases', () => {
    const source = makeCase('C1', 10);
    const result = simulateReduceWait([source], { activity: 'Approval', fraction: 0.4 });
    expect(result.eligibleCaseCount).toBe(1);
    expect(result.cases[0].projectedElapsedMin).toBe(16);
    expect(result.waitSavedMin).toBe(4);
    // Source case must remain strictly immutable
    expect(source.activities[0].waitMin).toBe(10);
    expect(source.elapsedMin).toBe(20);
  });

  it('2. zero intervention (0%) is exact identity', () => {
    const result = simulateReduceWait([makeCase('C1', 10, 20)], { activity: 'Approval', fraction: 0 });
    expect(result.eligibleCaseCount).toBe(1);
    expect(result.cases[0].projectedElapsedMin).toBe(20);
    expect(result.cases[0].projectedWaitMin).toBe(10);
    expect(result.cases[0].waitSavedMin).toBe(0);
    expect(result.waitSavedMin).toBe(0);
  });

  it('3. rejects invalid bounds (< 0, > 1, NaN, infinite)', () => {
    expect(() => simulateReduceWait([makeCase('C1', 10)], { activity: 'Approval', fraction: 1.1 })).toThrow();
    expect(() => simulateReduceWait([makeCase('C1', 10)], { activity: 'Approval', fraction: -0.1 })).toThrow();
    expect(() => simulateReduceWait([makeCase('C1', 10)], { activity: 'Approval', fraction: Number.NaN })).toThrow();
    expect(validateReduceWaitIntervention({ activity: '', fraction: 0.5 })).toBe('Activity is required.');
  });

  it('4. rejects cases with missing mandatory controls', () => {
    const missingCase = makeCase('C-MISSING', 10, 20, ['MISSING_MANDATORY']);
    const result = simulateReduceWait([missingCase], { activity: 'Approval', fraction: 0.5 });
    expect(result.rejectedCaseCount).toBe(1);
    expect(result.eligibleCaseCount).toBe(0);
    expect(result.rejectedCases[0].caseId).toBe('C-MISSING');
    expect(result.rejectedCases[0].reason).toContain('MISSING_MANDATORY');
    expect(result.rejectedCases[0].evidenceIds).toEqual(['ev-C-MISSING']);
  });

  it('5. rejects cases with mandatory order gaps or order deviations', () => {
    const orderGapCase = makeCase('C-ORDER-GAP', 10, 20, ['MANDATORY_ORDER_GAP']);
    const result = simulateReduceWait([orderGapCase], { activity: 'Approval', fraction: 0.5 });
    expect(result.rejectedCaseCount).toBe(1);
    expect(result.rejectedCases[0].reason).toContain('MANDATORY_ORDER_GAP');
  });

  it('6. rejects unauthorized alternative routes', () => {
    const unauthCase = makeCase('C-UNAUTH', 10, 20, ['UNAUTHORIZED_ALTERNATIVE']);
    const result = simulateReduceWait([unauthCase], { activity: 'Approval', fraction: 0.5 });
    expect(result.rejectedCaseCount).toBe(1);
    expect(result.rejectedCases[0].reason).toContain('UNAUTHORIZED_ALTERNATIVE');
  });

  it('7. rejects cases with OVERLAP flag or sequential timestamp overlaps', () => {
    // Flagged overlap
    const overlapFlagCase = makeCase('C-OVERLAP-FLAG', 10, 20, ['OVERLAP']);
    const res1 = simulateReduceWait([overlapFlagCase], { activity: 'Approval', fraction: 0.5 });
    expect(res1.rejectedCaseCount).toBe(1);
    expect(res1.rejectedCases[0].reason).toContain('OVERLAP');

    // Sequential timing overlap without flag
    const overlapTimingCase: CaseResult = {
      ...makeCase('C-OVERLAP-TIMING', 10, 20),
      activities: [
        {
          key: 'act-1',
          name: 'Approval',
          startMs: 1000,
          endMs: 3000, // ends at 3000
          waitMin: 10,
          processMin: 1,
          startEventId: 's-1',
          endEventId: 'e-1',
          flags: [],
        },
        {
          key: 'act-2',
          name: 'Review',
          startMs: 2500, // starts at 2500 < 3000 -> overlap!
          endMs: 4000,
          waitMin: 5,
          processMin: 1,
          startEventId: 's-2',
          endEventId: 'e-2',
          flags: [],
        },
      ],
    };
    const res2 = simulateReduceWait([overlapTimingCase], { activity: 'Approval', fraction: 0.5 });
    expect(res2.rejectedCaseCount).toBe(1);
    expect(res2.rejectedCases[0].reason).toContain('Unsafe overlapping activity timestamps');
  });

  it('8. rejects cases with evidence gaps or partial data quality', () => {
    const partialCase = makeCase('C-PARTIAL', 10, 20, [], 'partial');
    const gapCase = makeCase('C-GAP', 10, 20, ['EVIDENCE_GAP']);

    const result = simulateReduceWait([partialCase, gapCase], { activity: 'Approval', fraction: 0.5 });
    expect(result.rejectedCaseCount).toBe(2);
    expect(result.eligibleCaseCount).toBe(0);
  });

  it('9. canonical simulateInterventions produces valid SimulationResult contract', () => {
    const c1 = makeCase('C1', 10, 20);
    const c2 = makeCase('C2', 20, 30);
    const cIneligible = makeCase('C-BAD', 10, 20, ['OVERLAP']);

    const canonical = simulateInterventions([c1, c2, cIneligible], {
      interventions: [
        {
          kind: 'reduceWait',
          activity: 'Approval',
          fraction: 0.5,
        },
      ],
    });

    expect(canonical.baseline.sampleSize).toBe(3);
    expect(canonical.baseline.totalQueueMin).toBe(40); // 10 + 20 + 10
    expect(canonical.affectedCaseIds).toEqual(['C1', 'C2']);
    expect(canonical.rejectedCaseIds).toEqual(['C-BAD']);
    expect(canonical.delta.queueMin).toBe(-15); // Projected (25) minus baseline (40) = -15
    expect(canonical.projected.totalQueueMin).toBe(25); // 40 - 15 = 25
    expect(canonical.assumptions.length).toBeGreaterThan(0);
    expect(canonical.limitations.length).toBeGreaterThan(0);
  });
});
