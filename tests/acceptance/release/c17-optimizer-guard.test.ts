import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult, ConformanceResult, SOPStep } from '../../../src/contracts';
import { complianceGuard } from '../../../src/core/compliance';
import { evaluateRouteMetrics } from '../../../src/intelligence/optimization';

const sop: SOPStep[] = [
  { route: 'Standard', sequence: 1, activity: 'A', control: 'Mandatory' },
  { route: 'Standard', sequence: 2, activity: 'B', control: 'Required' },
];

function buildCohort() {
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

describe('C17 Blocker Audit: Optimizer Canonical Conformance Guard Boundary', () => {
  it('confirms complianceGuard strictly rejects control-gap and missing mandatory cases', () => {
    const { conformance } = buildCohort();
    const rejectedMissingMandatory = conformance.map((c) => ({
      ...c,
      verdict: 'control-gap' as const,
      flags: ['MISSING_MANDATORY'] as ('STANDARD_PATH' | 'MISSING_MANDATORY')[],
    }));

    for (const c of rejectedMissingMandatory) {
      expect(complianceGuard.isSafeConforming(c)).toBe(false);
    }
  });

  it('verifies production optimization guard: evaluateRouteMetrics enforces canonical conformance filter (resolving C17)', () => {
    const { cases, inputs, conformance } = buildCohort();
    const nonConforming = conformance.map((c) => ({
      ...c,
      verdict: 'control-gap' as const,
      flags: ['MISSING_MANDATORY'] as ('STANDARD_PATH' | 'MISSING_MANDATORY')[],
    }));

    // Compliance guard strictly rejects this cohort from optimization
    const isSafe = nonConforming.every((c) => complianceGuard.isSafeConforming(c));
    expect(isSafe).toBe(false);

    // Production evaluateRouteMetrics now accepts the 5th parameter (conformance results)
    // to strictly enforce safety guard C17:
    const safeMetrics = evaluateRouteMetrics('Standard', cases, inputs, sop, conformance);
    expect(safeMetrics.isEligibleForComparison).toBe(true);

    const blockedMetrics = evaluateRouteMetrics('Standard', cases, inputs, sop, nonConforming);
    expect(blockedMetrics.isEligibleForComparison).toBe(false);
    expect(blockedMetrics.reasonsExcludedFromComparison).toContain('Contains cases with canonical compliance violations or non-conforming verdicts.');
  });
});
