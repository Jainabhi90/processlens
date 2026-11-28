import { describe, expect, it } from 'vitest';
import type { CaseResult, CaseInput, SOPStep, SimulationRequest, ConformanceResult } from '../../../src/contracts';
import {
  simulateReduceWait,
  executeSimulation,
  isCaseEligibleForSimulation,
} from '../../../src/intelligence/simulation';
import {
  evaluateRouteMetrics,
} from '../../../src/intelligence/optimization';

const makeCase = (
  id: string,
  wait: number,
  elapsed = 20,
  overrides: Partial<CaseResult> = {}
): CaseResult => ({
  caseId: id,
  path: ['Intake', 'Approval'],
  completedPath: ['Intake', 'Approval'],
  activities: [
    {
      key: `${id}-1`,
      name: 'Intake',
      startMs: 1000,
      endMs: 2000,
      waitMin: 0,
      processMin: 1,
      startEventId: `s1-${id}`,
      endEventId: `e1-${id}`,
      flags: [],
    },
    {
      key: `${id}-2`,
      name: 'Approval',
      startMs: 2000 + wait * 60000,
      endMs: 3000 + wait * 60000,
      waitMin: wait,
      processMin: 1,
      startEventId: `s2-${id}`,
      endEventId: `e2-${id}`,
      flags: [],
    },
  ],
  status: 'Completed',
  elapsedMin: elapsed,
  elapsedKind: 'final',
  longestWait: null,
  route: 'Standard',
  flags: [],
  evidenceIds: [`ev-${id}`],
  dataQuality: 'complete',
  ...overrides,
});

describe('AR-05 / I4 Simulation and Optimization Guardrails', () => {
  it('SIM-01: Projects bounded wait reduction without mutating source cases', () => {
    const source = makeCase('C1', 10, 20);
    const originalWait = source.activities[1].waitMin;
    const originalElapsed = source.elapsedMin;

    const result = simulateReduceWait([source], { activity: 'Approval', fraction: 0.4 });
    expect(result.eligibleCaseCount).toBe(1);
    expect(result.cases[0].projectedElapsedMin).toBe(16);
    expect(result.waitSavedMin).toBe(4);

    // Source immutability
    expect(source.activities[1].waitMin).toBe(originalWait);
    expect(source.elapsedMin).toBe(originalElapsed);
  });

  it('SIM-01: 0% intervention is identity, 100% reduces valid wait to zero', () => {
    const case1 = makeCase('C1', 10, 20);
    const zeroRes = simulateReduceWait([case1], { activity: 'Approval', fraction: 0 });
    expect(zeroRes.cases[0].projectedElapsedMin).toBe(20);
    expect(zeroRes.waitSavedMin).toBe(0);

    const fullRes = simulateReduceWait([case1], { activity: 'Approval', fraction: 1.0 });
    expect(fullRes.cases[0].projectedElapsedMin).toBe(10);
    expect(fullRes.waitSavedMin).toBe(10);
  });

  it('SIM-02: Rejects invalid intervention bounds (< 0 or > 1)', () => {
    const c = makeCase('C1', 10);
    expect(() => simulateReduceWait([c], { activity: 'Approval', fraction: 1.1 })).toThrow();
    expect(() => simulateReduceWait([c], { activity: 'Approval', fraction: -0.1 })).toThrow();
  });

  it('SIM-03: Rejects overlapping workflow activities from simulation eligibility', () => {
    // Case with OVERLAP flag
    const overlapCase = makeCase('C-OVERLAP', 10, 20, {
      flags: ['OVERLAP'],
    });

    const check = isCaseEligibleForSimulation(overlapCase);
    expect(check.eligible).toBe(false);
    expect(check.reason).toContain('OVERLAP');

    const res = simulateReduceWait([overlapCase], { activity: 'Approval', fraction: 0.5 });
    expect(res.eligibleCaseCount).toBe(0);
    expect(res.rejectedCaseCount).toBe(1);
    expect(res.cases[0].eligible).toBe(false);
  });

  it('SIM-03: Rejects timestamp concurrency overlap from simulation eligibility', () => {
    // Activity 2 starts before activity 1 ends
    const badTimingCase = makeCase('C-BAD-TIME', 10, 20, {
      activities: [
        {
          key: 'act-1',
          name: 'Intake',
          startMs: 1000,
          endMs: 5000,
          waitMin: 0,
          processMin: 4,
          startEventId: 'e1',
          endEventId: 'e2',
          flags: [],
        },
        {
          key: 'act-2',
          name: 'Approval',
          startMs: 3000, // Starts before 5000! Concurrency overlap!
          endMs: 6000,
          waitMin: 0,
          processMin: 3,
          startEventId: 'e3',
          endEventId: 'e4',
          flags: [],
        },
      ],
    });

    const check = isCaseEligibleForSimulation(badTimingCase);
    expect(check.eligible).toBe(false);
    expect(check.reason).toContain('concurrency overlap');
  });

  it('SIM-04: Rejects cases with missing mandatory controls or mandatory order gaps', () => {
    const missingMandatoryCase = makeCase('C-MISSING', 10, 20, {
      flags: ['MISSING_MANDATORY'],
    });
    expect(isCaseEligibleForSimulation(missingMandatoryCase).eligible).toBe(false);

    const orderGapCase = makeCase('C-ORDER-GAP', 10, 20, {
      flags: ['MANDATORY_ORDER_GAP'],
    });
    expect(isCaseEligibleForSimulation(orderGapCase).eligible).toBe(false);
  });

  it('SIM-05: Rejects unauthorized or unknown routes from simulation eligibility', () => {
    const unauthCase = makeCase('C-UNAUTH', 10, 20, {
      flags: ['UNAUTHORIZED_ALTERNATIVE'],
    });
    expect(isCaseEligibleForSimulation(unauthCase).eligible).toBe(false);

    const unknownRouteCase = makeCase('C-UNKNOWN', 10, 20, {
      route: 'Unknown',
      flags: ['UNKNOWN_ROUTE'],
    });
    expect(isCaseEligibleForSimulation(unknownRouteCase).eligible).toBe(false);
  });

  it('SIM-06: Rejects unreliable evidence or partial data quality', () => {
    const evidenceGapCase = makeCase('C-EV-GAP', 10, 20, {
      flags: ['EVIDENCE_GAP'],
      evidenceIds: [],
    });
    expect(isCaseEligibleForSimulation(evidenceGapCase).eligible).toBe(false);

    const partialQualityCase = makeCase('C-PARTIAL', 10, 20, {
      dataQuality: 'partial',
    });
    expect(isCaseEligibleForSimulation(partialQualityCase).eligible).toBe(false);
  });

  it('SIM-07: Canonical executeSimulation computes valid before/after distributions and preserves source snapshot', () => {
    const validCases = [
      makeCase('C1', 10, 30),
      makeCase('C2', 20, 40),
      makeCase('C3', 30, 50),
    ];

    const invalidCases = [
      makeCase('C-BAD-1', 10, 30, { flags: ['OVERLAP'] }),
      makeCase('C-BAD-2', 10, 30, { flags: ['MISSING_MANDATORY'] }),
    ];

    const allCases = [...validCases, ...invalidCases];
    const initialInputClone = JSON.stringify(allCases);

    const request: SimulationRequest = {
      interventions: [
        {
          kind: 'reduceWait',
          activity: 'Approval',
          fraction: 0.5,
        },
      ],
      filter: {},
    };

    const simResult = executeSimulation(allCases, request);

    expect(simResult.baseline.sampleSize).toBe(3);
    expect(simResult.projected.sampleSize).toBe(3);
    expect(simResult.affectedCaseIds).toEqual(['C1', 'C2', 'C3']);
    expect(simResult.rejectedCaseIds).toEqual(['C-BAD-1', 'C-BAD-2']);

    // Baseline queue: 10 + 20 + 30 = 60
    expect(simResult.baseline.totalQueueMin).toBe(60);
    // Projected queue: 5 + 10 + 15 = 30
    expect(simResult.projected.totalQueueMin).toBe(30);
    expect(simResult.delta.queueMin).toBe(30);

    // Baseline elapsed median: [30, 40, 50] -> 40
    expect(simResult.baseline.elapsed.median).toBe(40);
    // Projected elapsed: [25, 30, 35] -> 30
    expect(simResult.projected.elapsed.median).toBe(30);
    expect(simResult.delta.medianElapsedMin).toBe(10);

    // Source cases must be strictly unmodified
    expect(JSON.stringify(allCases)).toBe(initialInputClone);
  });
});

describe('I3 Optimization Guardrails: Overlap and Conformance Boundary', () => {
  const sop: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Mandatory' },
    { route: 'FastTrack', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'FastTrack', sequence: 2, activity: 'Approval', control: 'Mandatory' },
  ];

  it('excludes routes containing cases with OVERLAP flags from route comparison', () => {
    const cases: CaseResult[] = [];
    const inputs: CaseInput[] = [];

    for (let i = 1; i <= 5; i++) {
      cases.push(
        makeCase(`STD-${i}`, 10, 20, {
          flags: i === 1 ? ['OVERLAP'] : [],
        })
      );
      inputs.push({
        caseId: `STD-${i}`,
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'High',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      });
    }

    const metrics = evaluateRouteMetrics('Standard', cases, inputs, sop);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(
      metrics.reasonsExcludedFromComparison.some((r) => r.includes('overlapping or unsafe timing'))
    ).toBe(true);
  });

  it('rejects candidate routes when precomputed ConformanceResult indicates mandatory control gap', () => {
    const cases: CaseResult[] = [];
    const inputs: CaseInput[] = [];
    const conformance: ConformanceResult[] = [];

    for (let i = 1; i <= 5; i++) {
      cases.push(makeCase(`FT-${i}`, 5, 10, { route: 'FastTrack' }));
      inputs.push({
        caseId: `FT-${i}`,
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'High',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      });
      conformance.push({
        caseId: `FT-${i}`,
        route: 'FastTrack',
        expectedPath: ['Intake', 'Approval'],
        observedPath: ['Intake'],
        applicableRuleIds: ['RULE-1'],
        flags: i === 1 ? ['MISSING_MANDATORY'] : ['APPROVED_ALTERNATIVE'],
        evidenceIds: [`ev-FT-${i}`],
        quality: 'complete',
        verdict: i === 1 ? 'control-gap' : 'conforming',
        findings: [],
        limitations: [],
      });
    }

    const metrics = evaluateRouteMetrics('FastTrack', cases, inputs, sop, conformance);
    expect(metrics.isEligibleForComparison).toBe(false);
    expect(metrics.complianceStatus).toBe('non_compliant');
    expect(
      metrics.reasonsExcludedFromComparison.some((r) => r.includes('missing mandatory controls'))
    ).toBe(true);
  });
});
