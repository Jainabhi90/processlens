import { describe, it, expect } from 'vitest';
import type { CaseResult, CaseInput, SOPStep } from '../../src/contracts';
import {
  analyzeRouteOptimization,
  evaluateRouteMetrics,
  classifyRoute,
} from '../../src/intelligence/optimization';

function createMockCase(
  caseId: string,
  route: string,
  waitMin: number,
  elapsedMin: number,
  activities: string[] = ['Intake', 'Approval', 'Execution'],
  status: 'Completed' | 'In progress' | 'Unknown' = 'Completed',
  dataQuality: 'complete' | 'partial' | 'invalid' = 'complete',
  flags: string[] = [],
  evidenceIds: string[] = [`ev-${caseId}-1`]
): CaseResult {
  return {
    caseId,
    path: activities,
    completedPath: status === 'Completed' ? activities : [],
    status,
    elapsedMin,
    elapsedKind: status === 'Completed' ? 'final' : 'observed',
    longestWait: null,
    route,
    flags,
    evidenceIds,
    dataQuality,
    activities: activities.map((name, i) => ({
      key: `${caseId}-act-${i}`,
      name,
      startMs: 1000 + i * 1000,
      endMs: 2000 + i * 1000,
      waitMin: i === 0 ? waitMin : 0,
      processMin: 1,
      startEventId: `ev-${caseId}-start-${i}`,
      endEventId: `ev-${caseId}-end-${i}`,
      flags: [],
    })),
  };
}

function createMockInput(
  caseId: string,
  priority = 'High',
  complexity = 'Low',
  routeAuthorization = 'Standard'
): CaseInput {
  return {
    caseId,
    openedAtMs: 1000,
    status: 'Completed',
    routeAuthorization,
    priority,
    complexity,
    channel: 'Web',
    site: 'Site1',
  };
}

describe('Lead Optimization Reproduction Guard: AR-04 Eligibility Bugs', () => {
  const sop: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Mandatory' },
    { route: 'Standard', sequence: 3, activity: 'Execution', control: 'Required' },
    { route: 'FastTrack', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'FastTrack', sequence: 2, activity: 'Approval', control: 'Mandatory' },
    { route: 'FastTrack', sequence: 3, activity: 'Execution', control: 'Required' },
  ];

  it('Failure 1: Complete standard cohort with MANDATORY_ORDER_GAP must be excluded', () => {
    // 5 standard cases where mandatory 'Approval' occurs AFTER 'Execution' (sequence gap)
    const stdCases: CaseResult[] = [];
    const stdInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      stdCases.push(
        createMockCase(
          `STD-${i}`,
          'Standard',
          20,
          25,
          ['Intake', 'Execution', 'Approval'], // Execution before Approval violates order!
          'Completed',
          'complete',
          ['MANDATORY_ORDER_GAP']
        )
      );
      stdInputs.push(createMockInput(`STD-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('Standard', stdCases, stdInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.complianceStatus).toBe('non_compliant');
    expect(metrics.reasonsExcludedFromComparison.some((r) => r.includes('MANDATORY_ORDER_GAP'))).toBe(true);

    const fastTrackCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`FT-${i}`, 'FastTrack', 5, 10, ['Intake', 'Approval', 'Execution'])
    );
    const fastTrackInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`FT-${i}`, 'High', 'Low', 'Approved')
    );

    const result = analyzeRouteOptimization([...stdCases, ...fastTrackCases], [...stdInputs, ...fastTrackInputs], sop);
    expect(result.comparisons).toHaveLength(0);
    expect(result.excludedRoutes.some((r) => r.route === 'Standard')).toBe(true);
  });

  it('Failure 2: Complete cohort with EVIDENCE_GAP must be excluded', () => {
    // 5 FastTrack cases that are complete and compliant, but have EVIDENCE_GAP
    const ftCases: CaseResult[] = [];
    const ftInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      ftCases.push(
        createMockCase(
          `FT-${i}`,
          'FastTrack',
          5,
          10,
          ['Intake', 'Approval', 'Execution'],
          'Completed',
          'complete',
          ['EVIDENCE_GAP'],
          [] // empty evidence IDs
        )
      );
      ftInputs.push(createMockInput(`FT-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', ftCases, ftInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.evidenceQuality).toBe('partial');
    expect(metrics.reasonsExcludedFromComparison.some((r) => r.includes('EVIDENCE_GAP'))).toBe(true);

    const stdCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`STD-${i}`, 'Standard', 20, 25, ['Intake', 'Approval', 'Execution'])
    );
    const stdInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`STD-${i}`, 'High', 'Low', 'Approved')
    );

    const result = analyzeRouteOptimization([...stdCases, ...ftCases], [...stdInputs, ...ftInputs], sop);
    expect(result.comparisons).toHaveLength(0);
    expect(result.excludedRoutes.some((r) => r.route === 'FastTrack')).toBe(true);
  });

  it('Failure 3: Distinct alternative route with routeAuthorization = "Standard" must not be treated as approved merely because its route name appears in the SOP', () => {
    // FastTrack appears in the SOP, but cases have routeAuthorization = "Standard"
    const ftCases: CaseResult[] = [];
    const ftInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      ftCases.push(
        createMockCase(`FT-STD-${i}`, 'FastTrack', 5, 10, ['Intake', 'Approval', 'Execution'])
      );
      ftInputs.push(createMockInput(`FT-STD-${i}`, 'High', 'Low', 'Standard')); // Not "Approved"!
    }

    const classification = classifyRoute('FastTrack', sop, ftInputs, ftCases);
    expect(classification).toBe('unauthorized');

    const metrics = evaluateRouteMetrics('FastTrack', ftCases, ftInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.classification).toBe('unauthorized');
    expect(metrics.reasonsExcludedFromComparison).toContain('Unauthorized alternative route rejected by policy.');

    const stdCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`STD-${i}`, 'Standard', 20, 25, ['Intake', 'Approval', 'Execution'])
    );
    const stdInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`STD-${i}`, 'High', 'Low', 'Approved')
    );

    const result = analyzeRouteOptimization([...stdCases, ...ftCases], [...stdInputs, ...ftInputs], sop);
    expect(result.comparisons).toHaveLength(0);
    const excluded = result.excludedRoutes.find((r) => r.route === 'FastTrack');
    expect(excluded).toBeDefined();
    expect(excluded?.reasons).toContain('Unauthorized alternative route rejected by policy.');
  });

  it('Rejects pseudo-approval labels like "authorized", "expedited", or "fasttrack"', () => {
    const pseudoLabels = ['authorized', 'expedited', 'fasttrack', 'Standard', 'Pending'];
    for (const label of pseudoLabels) {
      const cases = [createMockCase('C-1', 'FastTrack', 5, 10)];
      const inputs = [createMockInput('C-1', 'High', 'Low', label)];
      const classification = classifyRoute('FastTrack', sop, inputs, cases);
      expect(classification).toBe('unauthorized');
    }
  });

  it('Does not treat ordinary Required steps as Mandatory controls', () => {
    // Route has: Intake (Required), Approval (Mandatory), Execution (Required)
    // Case skips Intake (Required), but executes Approval (Mandatory) and Execution (Required)
    const cases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`REQ-${i}`, 'FastTrack', 5, 10, ['Approval', 'Execution'])
    );
    const inputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`REQ-${i}`, 'High', 'Low', 'Approved')
    );

    const metrics = evaluateRouteMetrics('FastTrack', cases, inputs, sop);
    // Should NOT have MISSING_MANDATORY or MANDATORY_ORDER_GAP
    expect(metrics.reasonsExcludedFromComparison.some((r) => r.includes('missing mandatory controls'))).toBe(false);
    expect(metrics.reasonsExcludedFromComparison.some((r) => r.includes('MANDATORY_ORDER_GAP'))).toBe(false);
  });

  it('Permits safe approved-alternative comparison when all rules are satisfied', () => {
    const stdCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`STD-${i}`, 'Standard', 20, 25, ['Intake', 'Approval', 'Execution'])
    );
    const stdInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`STD-${i}`, 'High', 'Low', 'Approved')
    );

    const ftCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`FT-${i}`, 'FastTrack', 5, 10, ['Intake', 'Approval', 'Execution'])
    );
    const ftInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`FT-${i}`, 'High', 'Low', 'Approved')
    );

    const result = analyzeRouteOptimization([...stdCases, ...ftCases], [...stdInputs, ...ftInputs], sop);
    expect(result.comparisons).toHaveLength(1);
    const comp = result.comparisons[0];
    expect(comp.standardRoute).toBe('Standard');
    expect(comp.alternativeRoute).toBe('FastTrack');
    expect(comp.sampleSize).toEqual({ standard: 5, alternative: 5 });
    expect(comp.metrics.standardWaitMedian).toBe(20);
    expect(comp.metrics.alternativeWaitMedian).toBe(5);
    expect(comp.observationalSummary).toContain('This route was observed to have lower median waiting time');
    expect(comp.observationalSummary).not.toContain('causes faster processing');
    expect(comp.sourceCaseIds.standard).toEqual(['STD-1', 'STD-2', 'STD-3', 'STD-4', 'STD-5']);
    expect(comp.sourceCaseIds.alternative).toEqual(['FT-1', 'FT-2', 'FT-3', 'FT-4', 'FT-5']);
  });
});
