import { describe, it, expect } from 'vitest';
import type { CaseResult, CaseInput, SOPStep } from '../../../src/contracts';
import {
  analyzeRouteOptimization,
  evaluateRouteMetrics,
  MINIMUM_COHORT_SIZE,
} from '../../../src/intelligence/optimization';

function createMockCase(
  caseId: string,
  route: string,
  waitMin: number,
  elapsedMin: number,
  activities: string[] = ['Intake', 'Approval', 'Execution'],
  status: 'Completed' | 'In progress' | 'Unknown' = 'Completed',
  dataQuality: 'complete' | 'partial' | 'invalid' = 'complete',
  flags: string[] = []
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
    evidenceIds: [`ev-${caseId}-1`],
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

describe('AR-04: Compliance-Aware Route Optimization', () => {
  const sop: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Mandatory' },
    { route: 'Standard', sequence: 3, activity: 'Execution', control: 'Required' },
    { route: 'FastTrack', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'FastTrack', sequence: 2, activity: 'Approval', control: 'Mandatory' },
    { route: 'FastTrack', sequence: 3, activity: 'Execution', control: 'Required' },
  ];

  it('compares approved standard versus alternative routes when all criteria are met', () => {
    // 5 standard cases (wait 20 min) and 5 FastTrack cases (wait 5 min), all High/Low cohort
    const standardCases: CaseResult[] = [];
    const standardInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      standardCases.push(createMockCase(`STD-${i}`, 'Standard', 20, 25));
      standardInputs.push(createMockInput(`STD-${i}`, 'High', 'Low', 'Approved'));
    }

    const fastTrackCases: CaseResult[] = [];
    const fastTrackInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      fastTrackCases.push(createMockCase(`FT-${i}`, 'FastTrack', 5, 10));
      fastTrackInputs.push(createMockInput(`FT-${i}`, 'High', 'Low', 'Approved'));
    }

    const allCases = [...standardCases, ...fastTrackCases];
    const allInputs = [...standardInputs, ...fastTrackInputs];

    const result = analyzeRouteOptimization(allCases, allInputs, sop);
    expect(result.comparisons).toHaveLength(1);

    const comp = result.comparisons[0];
    expect(comp.standardRoute).toBe('Standard');
    expect(comp.alternativeRoute).toBe('FastTrack');
    expect(comp.cohort).toEqual({ priority: 'High', complexity: 'Low' });
    expect(comp.sampleSize).toEqual({ standard: 5, alternative: 5 });

    // Observational language check
    expect(comp.observationalSummary).toContain('This route was observed to have lower median waiting time');
    expect(comp.observationalSummary).not.toContain('causes faster processing');
    expect(comp.metrics.standardWaitMedian).toBe(20);
    expect(comp.metrics.alternativeWaitMedian).toBe(5);

    // Source case linkage
    expect(comp.sourceCaseIds.standard).toEqual(['STD-1', 'STD-2', 'STD-3', 'STD-4', 'STD-5']);
    expect(comp.sourceCaseIds.alternative).toEqual(['FT-1', 'FT-2', 'FT-3', 'FT-4', 'FT-5']);
  });

  it('rejects unauthorized alternative routes regardless of speed', () => {
    // 5 cases of an unauthorized route that is very fast (wait 1 min)
    const unauthorizedCases: CaseResult[] = [];
    const unauthorizedInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      unauthorizedCases.push(createMockCase(`UNAUTH-${i}`, 'BypassRoute', 1, 2));
      unauthorizedInputs.push(createMockInput(`UNAUTH-${i}`, 'High', 'Low', 'Unauthorized'));
    }

    const result = analyzeRouteOptimization(unauthorizedCases, unauthorizedInputs, sop);
    expect(result.comparisons).toHaveLength(0);

    const excluded = result.excludedRoutes.find((r) => r.route === 'BypassRoute');
    expect(excluded).toBeDefined();
    expect(excluded?.reasons).toContain('Unauthorized alternative route rejected by policy.');
  });

  it('rejects routes with missing mandatory controls even if approved and fast', () => {
    // FastTrack cases missing mandatory 'Approval' step
    const missingControlCases: CaseResult[] = [];
    const missingControlInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      missingControlCases.push(
        createMockCase(`SKIP-${i}`, 'FastTrack', 2, 5, ['Intake', 'Execution']) // skipped 'Approval'!
      );
      missingControlInputs.push(createMockInput(`SKIP-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', missingControlCases, missingControlInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.reasonsExcludedFromComparison).toContain(
      'Contains cases with missing mandatory controls or compliance violations.'
    );
  });

  it('enforces minimum cohort size of 5', () => {
    // Only 4 FastTrack cases
    const smallCases: CaseResult[] = [];
    const smallInputs: CaseInput[] = [];
    for (let i = 1; i <= 4; i++) {
      smallCases.push(createMockCase(`SMALL-${i}`, 'FastTrack', 5, 10));
      smallInputs.push(createMockInput(`SMALL-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', smallCases, smallInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.reasonsExcludedFromComparison).toContain(
      `Insufficient cohort size (4 < minimum ${MINIMUM_COHORT_SIZE}).`
    );
  });

  it('rejects comparison across unequal cohort metadata (priority and complexity)', () => {
    // 5 standard cases with High/Low
    const standardCases = [1, 2, 3, 4, 5].map((i) => createMockCase(`S-${i}`, 'Standard', 20, 25));
    const standardInputs = [1, 2, 3, 4, 5].map((i) => createMockInput(`S-${i}`, 'High', 'Low', 'Approved'));

    // 5 FastTrack cases with Low/High (different cohort attributes!)
    const altCases = [1, 2, 3, 4, 5].map((i) => createMockCase(`A-${i}`, 'FastTrack', 5, 10));
    const altInputs = [1, 2, 3, 4, 5].map((i) => createMockInput(`A-${i}`, 'Low', 'High', 'Approved'));

    const result = analyzeRouteOptimization([...standardCases, ...altCases], [...standardInputs, ...altInputs], sop);
    // Should NOT compare High/Low to Low/High
    expect(result.comparisons).toHaveLength(0);
  });

  it('excludes incomplete cases from final elapsed and duration comparison', () => {
    const incompleteCases: CaseResult[] = [];
    const incompleteInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      incompleteCases.push(
        createMockCase(`INC-${i}`, 'FastTrack', 5, 10, ['Intake'], 'In progress')
      );
      incompleteInputs.push(createMockInput(`INC-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', incompleteCases, incompleteInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.reasonsExcludedFromComparison.some((r) => r.includes('incomplete cases'))).toBe(true);
  });

  it('excludes cases with unreliable evidence or partial data quality', () => {
    const partialCases: CaseResult[] = [];
    const partialInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      partialCases.push(
        createMockCase(`PART-${i}`, 'FastTrack', 5, 10, ['Intake', 'Approval', 'Execution'], 'Completed', 'partial')
      );
      partialInputs.push(createMockInput(`PART-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', partialCases, partialInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.reasonsExcludedFromComparison).toContain(
      'Unreliable evidence or incomplete data quality records present.'
    );
  });

  it('treats unfamiliar recurring routes as process-owner review items only', () => {
    // 6 cases of recurring route 'ShadowRoute' not in SOP and without authorization
    const shadowCases: CaseResult[] = [];
    const shadowInputs: CaseInput[] = [];
    for (let i = 1; i <= 6; i++) {
      shadowCases.push(createMockCase(`SHAD-${i}`, 'ShadowRoute', 8, 12));
      shadowInputs.push(createMockInput(`SHAD-${i}`, 'Normal', 'Medium', 'Unknown'));
    }

    const result = analyzeRouteOptimization(shadowCases, shadowInputs, sop);
    expect(result.comparisons).toHaveLength(0);
    expect(result.processOwnerReviewItems).toHaveLength(1);
    expect(result.processOwnerReviewItems[0].route).toBe('ShadowRoute');
    expect(result.processOwnerReviewItems[0].caseCount).toBe(6);
    expect(result.processOwnerReviewItems[0].description).toContain('Requires process-owner operational review');
  });

  it('handles empty datasets cleanly without throwing', () => {
    const result = analyzeRouteOptimization([], [], []);
    expect(result.totalRoutes).toBe(0);
    expect(result.routes).toEqual([]);
    expect(result.comparisons).toEqual([]);
    expect(result.processOwnerReviewItems).toEqual([]);
    expect(result.excludedRoutes).toEqual([]);
  });

  it('excludes a complete standard cohort with MANDATORY_ORDER_GAP', () => {
    const orderGapCases: CaseResult[] = [];
    const orderGapInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      orderGapCases.push(
        createMockCase(
          `STD-GAP-${i}`,
          'Standard',
          20,
          25,
          ['Intake', 'Execution', 'Approval'], // Execution before Approval violates order!
          'Completed',
          'complete',
          ['MANDATORY_ORDER_GAP']
        )
      );
      orderGapInputs.push(createMockInput(`STD-GAP-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('Standard', orderGapCases, orderGapInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.complianceStatus).toBe('non_compliant');
    expect(
      metrics.reasonsExcludedFromComparison.some((r) => r.includes('MANDATORY_ORDER_GAP'))
    ).toBe(true);
  });

  it('excludes a complete cohort with EVIDENCE_GAP', () => {
    const evidenceGapCases: CaseResult[] = [];
    const evidenceGapInputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      evidenceGapCases.push(
        createMockCase(
          `FT-EV-${i}`,
          'FastTrack',
          5,
          10,
          ['Intake', 'Approval', 'Execution'],
          'Completed',
          'complete',
          ['EVIDENCE_GAP']
        )
      );
      evidenceGapInputs.push(createMockInput(`FT-EV-${i}`, 'High', 'Low', 'Approved'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', evidenceGapCases, evidenceGapInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.evidenceQuality).toBe('partial');
    expect(
      metrics.reasonsExcludedFromComparison.some((r) => r.includes('EVIDENCE_GAP'))
    ).toBe(true);
  });

  it('does not treat distinct alternative route with routeAuthorization = "Standard" as approved merely because in SOP', () => {
    const cases: CaseResult[] = [];
    const inputs: CaseInput[] = [];
    for (let i = 1; i <= 5; i++) {
      cases.push(createMockCase(`FT-STD-${i}`, 'FastTrack', 5, 10));
      inputs.push(createMockInput(`FT-STD-${i}`, 'High', 'Low', 'Standard'));
    }

    const metrics = evaluateRouteMetrics('FastTrack', cases, inputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.classification).toBe('unauthorized');
    expect(metrics.reasonsExcludedFromComparison).toContain(
      'Unauthorized alternative route rejected by policy.'
    );
  });

  it('rejects cohorts with OVERLAP flags or overlapping activity timing', () => {
    // 5 cases with OVERLAP flag
    const overlapCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`OVL-${i}`, 'FastTrack', 5, 10, ['Intake', 'Approval', 'Execution'], 'Completed', 'complete', ['OVERLAP'])
    );
    const overlapInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`OVL-${i}`, 'High', 'Low', 'Approved')
    );

    const metrics = evaluateRouteMetrics('FastTrack', overlapCases, overlapInputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(
      metrics.reasonsExcludedFromComparison.some((r) => r.includes('overlapping or unsafe timing'))
    ).toBe(true);

    // Cases with physical timestamp overlap: activity 2 starts before activity 1 ends
    const timingOverlapCases: CaseResult[] = [1, 2, 3, 4, 5].map((i) => {
      const c = createMockCase(`TIMEOVL-${i}`, 'FastTrack', 5, 10);
      c.activities = [
        {
          key: `c${i}-1`,
          name: 'Intake',
          startMs: 1000,
          endMs: 3000,
          waitMin: 1,
          processMin: 2,
          startEventId: 'e1',
          endEventId: 'e2',
          flags: [],
        },
        {
          key: `c${i}-2`,
          name: 'Approval',
          startMs: 2000, // starts at 2000, before previous ended at 3000!
          endMs: 4000,
          waitMin: 1,
          processMin: 2,
          startEventId: 'e3',
          endEventId: 'e4',
          flags: [],
        },
      ];
      return c;
    });
    const timingOverlapInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`TIMEOVL-${i}`, 'High', 'Low', 'Approved')
    );

    const timingMetrics = evaluateRouteMetrics('FastTrack', timingOverlapCases, timingOverlapInputs, sop);
    expect(timingMetrics.isEligibleForComparison).toBe(false);
    expect(
      timingMetrics.reasonsExcludedFromComparison.some((r) => r.includes('overlapping or unsafe timing'))
    ).toBe(true);
  });

  it('rejects routes with unknown, ambiguous, or novel route classifications', () => {
    const unknownCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`UNK-${i}`, 'unknown', 5, 10, ['Intake', 'Approval', 'Execution'], 'Completed', 'complete', ['UNKNOWN_ROUTE'])
    );
    const unknownInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`UNK-${i}`, 'High', 'Low', 'Approved')
    );

    const unknownMetrics = evaluateRouteMetrics('unknown', unknownCases, unknownInputs, sop);
    expect(unknownMetrics.isEligibleForComparison).toBe(false);
    expect(
      unknownMetrics.reasonsExcludedFromComparison.some((r) => r.includes('unknown route or ambiguous'))
    ).toBe(true);

    const ambiguousCases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`AMB-${i}`, 'Ambiguous Route', 5, 10, ['Intake', 'Approval', 'Execution'], 'Completed', 'complete', ['AMBIGUOUS_PATH'])
    );
    const ambiguousInputs = [1, 2, 3, 4, 5].map((i) =>
      createMockInput(`AMB-${i}`, 'High', 'Low', 'Approved')
    );

    const ambMetrics = evaluateRouteMetrics('Ambiguous Route', ambiguousCases, ambiguousInputs, sop);
    expect(ambMetrics.isEligibleForComparison).toBe(false);
    expect(
      ambMetrics.reasonsExcludedFromComparison.some((r) => r.includes('unknown route or ambiguous'))
    ).toBe(true);
  });

  it('rejects alternative route if even one case lacks explicit Approved routeAuthorization', () => {
    const cases = [1, 2, 3, 4, 5].map((i) =>
      createMockCase(`MIX-${i}`, 'FastTrack', 5, 10, ['Intake', 'Approval', 'Execution'])
    );
    // 4 approved, 1 unapproved
    const inputs = [
      createMockInput('MIX-1', 'High', 'Low', 'Approved'),
      createMockInput('MIX-2', 'High', 'Low', 'Approved'),
      createMockInput('MIX-3', 'High', 'Low', 'Approved'),
      createMockInput('MIX-4', 'High', 'Low', 'Approved'),
      createMockInput('MIX-5', 'High', 'Low', 'Pending'), // Not Approved!
    ];

    const metrics = evaluateRouteMetrics('FastTrack', cases, inputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(
      metrics.reasonsExcludedFromComparison.some((r) => r.includes('Unauthorized alternative route'))
    ).toBe(true);
  });
});
