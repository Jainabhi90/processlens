import { expect, it } from 'vitest';
import type { CaseInput, CaseResult, ConformanceResult, SOPStep } from '../../../src/contracts';
import { complianceGuard } from '../../../src/core/compliance';
import { evaluateRouteMetrics } from '../../../src/intelligence/optimization';

const sop: SOPStep[] = [
  { route: 'Standard', sequence: 1, activity: 'A', control: 'Mandatory' },
  { route: 'Standard', sequence: 2, activity: 'B', control: 'Required' },
];
function cohort() {
  const cases: CaseResult[] = Array.from({ length: 5 }, (_, i) => ({
    caseId: `C${i}`,
    path: ['A', 'B'],
    completedPath: ['A', 'B'],
    status: 'Completed',
    route: 'Standard',
    elapsedMin: 4,
    elapsedKind: 'final',
    longestWait: null,
    flags: ['STANDARD_PATH'],
    dataQuality: 'complete',
    evidenceIds: [`a-s-${i}`, `a-e-${i}`, `b-s-${i}`, `b-e-${i}`],
    activities: [
      {
        key: '1',
        name: 'A',
        startMs: 60000,
        endMs: 120000,
        waitMin: 1,
        processMin: 1,
        startEventId: `a-s-${i}`,
        endEventId: `a-e-${i}`,
        flags: [],
      },
      {
        key: '2',
        name: 'B',
        startMs: 180000,
        endMs: 240000,
        waitMin: 1,
        processMin: 1,
        startEventId: `b-s-${i}`,
        endEventId: `b-e-${i}`,
        flags: [],
      },
    ],
  }));
  const inputs: CaseInput[] = cases.map((c) => ({
    caseId: c.caseId,
    openedAtMs: 0,
    status: 'Completed',
    routeAuthorization: 'Standard',
    priority: 'High',
    complexity: 'Low',
    channel: 'Web',
    site: 'S',
  }));
  const conformance: ConformanceResult[] = cases.map((c) => ({
    caseId: c.caseId,
    route: 'Standard',
    expectedPath: ['A', 'B'],
    observedPath: ['A', 'B'],
    applicableRuleIds: [],
    flags: ['STANDARD_PATH'],
    evidenceIds: [...c.evidenceIds],
    quality: 'complete',
    verdict: 'conforming',
    findings: [],
    limitations: [],
  }));
  return { cases, inputs, conformance };
}

it('preserves #25 physical overlap rejection without relying on an OVERLAP flag', () => {
  const { cases, inputs } = cohort();
  expect(evaluateRouteMetrics('Standard', cases, inputs, sop).isEligibleForComparison).toBe(true);
  cases.forEach((c) => {
    c.activities[1].startMs = 90000;
  });
  expect(evaluateRouteMetrics('Standard', cases, inputs, sop).isEligibleForComparison).toBe(false);
});

it.each([
  { verdict: 'review' as const, flag: 'REQUIRED_STEP_GAP' as const },
  { verdict: 'control-gap' as const, flag: 'MISSING_MANDATORY' as const },
])('C17 rejects canonical $verdict/$flag even if cached case flags look safe', ({ verdict, flag }) => {
  const { cases, inputs, conformance } = cohort();
  const rejected = conformance.map((c) => ({ ...c, verdict, flags: [flag] }));
  expect(rejected.every((c) => !complianceGuard.isSafeConforming(c))).toBe(true);
  // Reflect supplies that context through evaluateRouteMetrics
  const result = Reflect.apply(evaluateRouteMetrics, null, ['Standard', cases, inputs, sop, rejected]);
  expect(result.isEligibleForComparison).toBe(false);
});
