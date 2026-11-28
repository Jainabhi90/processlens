import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult, Event, SOPStep } from '../../src/contracts';
import { buildReplayTimeline, computeReplaySnapshotAtCursor } from '../../src/intelligence/replay';
import { analyzeRouteOptimization, classifyRoute, evaluateRouteMetrics } from '../../src/intelligence/optimization';
import { simulateReduceWait } from '../../src/intelligence/simulation';

function makeCaseResult(
  caseId: string,
  route: string,
  waitMin: number,
  elapsedMin: number,
  activities: string[],
  status: 'Completed' | 'In progress' = 'Completed',
  flags: string[] = [],
  quality: 'complete' | 'partial' = 'complete'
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
    evidenceIds: [`ev-${caseId}`],
    dataQuality: quality,
    activities: activities.map((name, i) => ({
      key: `${caseId}-a-${i}`,
      name,
      startMs: 1000 + i * 2000,
      endMs: 2000 + i * 2000,
      waitMin: i === 0 ? waitMin : 0,
      processMin: 16.67,
      startEventId: `s-${caseId}-${i}`,
      endEventId: `e-${caseId}-${i}`,
      flags: [],
    })),
  };
}

describe('Q5 Product Acceptance: Historical Replay Ordering, Unsafe Route Optimization Rejection & Simulation Safety', () => {
  it('strictly preserves deterministic replay timeline ordering and prevents premature completion', () => {
    const cases: CaseInput[] = [
      {
        caseId: 'C-ALPHA',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Web',
        site: 'Site1',
      },
      {
        caseId: 'C-BETA',
        openedAtMs: 2000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'Low',
        complexity: 'Standard',
        channel: 'Web',
        site: 'Site1',
      },
    ];

    // Events in chronological order: Start at 1500, Complete at 2000
    const events: Event[] = [
      {
        eventId: 'ev-start',
        caseId: 'C-ALPHA',
        activity: 'Intake',
        lifecycle: 'Start',
        tsMs: 1500,
        actorId: 'U1',
        department: 'Ops',
        system: 'Sys',
        stepInstance: '1',
        sourceRow: 1,
      },
      {
        eventId: 'ev-complete',
        caseId: 'C-ALPHA',
        activity: 'Intake',
        lifecycle: 'Complete',
        tsMs: 2000,
        actorId: 'U1',
        department: 'Ops',
        system: 'Sys',
        stepInstance: '1',
        sourceRow: 2,
      },
      {
        eventId: 'ev-beta-start',
        caseId: 'C-BETA',
        activity: 'Intake',
        lifecycle: 'Start',
        tsMs: 2500,
        actorId: 'U2',
        department: 'Ops',
        system: 'Sys',
        stepInstance: '1',
        sourceRow: 3,
      },
    ];

    const timeline = buildReplayTimeline(events, cases);
    expect(timeline.map((t) => t.id)).toEqual(['open-C-ALPHA', 'ev-start', 'open-C-BETA', 'ev-complete', 'ev-beta-start']);

    // At cursor 1200 ms: case is opened (queued), NOT active or completed despite final status = Completed
    const snapQueued = computeReplaySnapshotAtCursor('ds-test', events, cases, 1200);
    expect(snapQueued.cases['C-ALPHA'].state).toBe('queued');
    expect(snapQueued.cases['C-ALPHA'].completedActivities).toHaveLength(0);

    // At cursor 1600 ms: case is active (in-progress Intake)
    const snapActive = computeReplaySnapshotAtCursor('ds-test', events, cases, 1600);
    expect(snapActive.cases['C-ALPHA'].state).toBe('active');
    expect(snapActive.cases['C-ALPHA'].currentActivity).toBe('Intake');

    // At cursor 2000 ms: case completed Intake
    const snapCompleted = computeReplaySnapshotAtCursor('ds-test', events, cases, 2000);
    expect(snapCompleted.cases['C-ALPHA'].state).toBe('completed');
    expect(snapCompleted.cases['C-ALPHA'].completedActivities).toEqual(['Intake']);
  });

  it('rejects unsafe route optimizations: order violations, missing mandatory controls, and unapproved routes', () => {
    const sop: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'Security Review', control: 'Mandatory' },
      { route: 'Standard', sequence: 3, activity: 'Fulfillment', control: 'Required' },
      { route: 'BypassRoute', sequence: 1, activity: 'Intake', control: 'Required' },
      { route: 'BypassRoute', sequence: 2, activity: 'Fulfillment', control: 'Required' },
    ];

    // Cohort with mandatory order violation
    const orderViolations = [1, 2, 3, 4, 5].map((i) =>
      makeCaseResult(`V-${i}`, 'Standard', 10, 20, ['Intake', 'Fulfillment', 'Security Review'], 'Completed', [
        'MANDATORY_ORDER_GAP',
      ])
    );
    const orderInputs = [1, 2, 3, 4, 5].map((i) => ({
      caseId: `V-${i}`,
      openedAtMs: 1000,
      status: 'Completed' as const,
      routeAuthorization: 'Approved',
      priority: 'High',
      complexity: 'Low',
      channel: 'Web',
      site: 'Site1',
    }));

    const metricsOrder = evaluateRouteMetrics('Standard', orderViolations, orderInputs, sop);
    expect(metricsOrder.isEligibleForComparison).toBe(false);
    expect(metricsOrder.complianceStatus).toBe('non_compliant');

    // Cohort with unauthorized route
    const unapprovedCases = [1, 2, 3, 4, 5].map((i) =>
      makeCaseResult(`U-${i}`, 'BypassRoute', 5, 10, ['Intake', 'Fulfillment'], 'Completed')
    );
    const unapprovedInputs = [1, 2, 3, 4, 5].map((i) => ({
      caseId: `U-${i}`,
      openedAtMs: 1000,
      status: 'Completed' as const,
      routeAuthorization: 'Standard', // Not 'Approved'!
      priority: 'High',
      complexity: 'Low',
      channel: 'Web',
      site: 'Site1',
    }));

    expect(classifyRoute('BypassRoute', sop, unapprovedInputs, unapprovedCases)).toBe('unauthorized');

    const result = analyzeRouteOptimization(
      [...orderViolations, ...unapprovedCases],
      [...orderInputs, ...unapprovedInputs],
      sop
    );
    // Unsafe or unauthorized routes must NEVER yield comparisons
    expect(result.comparisons).toHaveLength(0);
    expect(result.excludedRoutes.length).toBeGreaterThan(0);
  });

  it('rejects invalid simulation bounds and preserves original case immutability', () => {
    const validCase = makeCaseResult('SIM-1', 'Standard', 20, 40, ['Intake']);

    // Fraction > 1 must be rejected
    expect(() => simulateReduceWait([validCase], { activity: 'Intake', fraction: 1.5 })).toThrow();
    // Fraction < 0 must be rejected
    expect(() => simulateReduceWait([validCase], { activity: 'Intake', fraction: -0.1 })).toThrow();

    // Partial evidence case must be excluded from simulation
    const partialCase = makeCaseResult('SIM-2', 'Standard', 20, 40, ['Intake'], 'In progress', [], 'partial');
    const simulationResult = simulateReduceWait([validCase, partialCase], { activity: 'Intake', fraction: 0.25 });

    expect(simulationResult.eligibleCaseCount).toBe(1);
    expect(simulationResult.rejectedCaseCount).toBe(1);
    expect(simulationResult.waitSavedMin).toBe(5); // 20 * 0.25 = 5
    expect(simulationResult.cases[0].projectedElapsedMin).toBe(35); // 40 - 5 = 35

    // Source object must remain completely unmutated
    expect(validCase.activities[0].waitMin).toBe(20);
    expect(validCase.elapsedMin).toBe(40);
  });
});
