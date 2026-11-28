import { describe, it, expect } from 'vitest';
import type { Event, CaseInput } from '../../../src/contracts';
import {
  estimateHistoricalPredictiveRisk,
  toCanonicalRisk,
  computeHistoricalRisks,
} from '../../../src/intelligence/prediction';

function createEvent(
  eventId: string,
  caseId: string,
  activity: string,
  lifecycle: 'Start' | 'Complete',
  tsMs: number,
  stepInstance: string,
  sourceRow: number
): Event {
  return {
    eventId,
    caseId,
    activity,
    lifecycle,
    tsMs,
    actorId: 'user1',
    department: 'Operations',
    system: 'SysA',
    stepInstance,
    sourceRow,
  };
}

describe('AR-06: Historical Predictive Risk', () => {
  const baseHistoricalCases: CaseInput[] = Array.from({ length: 10 }, (_, i) => ({
    caseId: `HIST-${i + 1}`,
    openedAtMs: 1000,
    status: 'Completed',
    routeAuthorization: 'Standard',
    priority: 'High',
    complexity: 'Standard',
    channel: 'Portal',
    site: 'US-East',
  }));

  const baseHistoricalEvents: Event[] = [];
  baseHistoricalCases.forEach((c, idx) => {
    const startTs = 2000 + idx * 200;
    const endTs = startTs + 500;
    baseHistoricalEvents.push(
      createEvent(`ev-${c.caseId}-start`, c.caseId, 'Review', 'Start', startTs, `step-${c.caseId}`, idx * 2 + 1),
      createEvent(`ev-${c.caseId}-end`, c.caseId, 'Review', 'Complete', endTs, `step-${c.caseId}`, idx * 2 + 2)
    );
  });

  it('1. future-event leakage prevention: ensures adding future events does not change earlier as-of result', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-1',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const asOfMs = 5000;

    const pastEvents: Event[] = [
      createEvent('ev-t1-start', 'TARGET-1', 'Review', 'Start', 3000, 'step-t1', 50),
    ];

    const futureEvents: Event[] = [
      createEvent('ev-t1-complete', 'TARGET-1', 'Review', 'Complete', 12000, 'step-t1', 51),
      createEvent('ev-t1-next-start', 'TARGET-1', 'Approval', 'Start', 13000, 'step-t2', 52),
      createEvent('ev-t1-next-complete', 'TARGET-1', 'Approval', 'Complete', 15000, 'step-t2', 53),
    ];

    const resultWithoutFuture = estimateHistoricalPredictiveRisk(
      'TARGET-1',
      asOfMs,
      [...baseHistoricalEvents, ...pastEvents],
      [...baseHistoricalCases, targetCase]
    );

    const resultWithFuture = estimateHistoricalPredictiveRisk(
      'TARGET-1',
      asOfMs,
      [...baseHistoricalEvents, ...pastEvents, ...futureEvents],
      [...baseHistoricalCases, targetCase]
    );

    expect(resultWithoutFuture.asOfMs).toBe(asOfMs);
    expect(resultWithFuture.asOfMs).toBe(asOfMs);
    expect(resultWithoutFuture.caseState).toBe('processing');
    expect(resultWithFuture.caseState).toBe('processing');
    expect(resultWithoutFuture.riskLevel).toBe(resultWithFuture.riskLevel);
    expect(resultWithoutFuture.observedWaitMs).toBe(resultWithFuture.observedWaitMs);
    expect(resultWithoutFuture.observedElapsedMs).toBe(resultWithFuture.observedElapsedMs);
    expect(resultWithFuture.evidenceIds).not.toContain('ev-t1-complete');
    expect(resultWithFuture.evidenceIds).not.toContain('ev-t1-next-start');
  });

  it('2. exact cohort match: prefers exact activity + priority + complexity match when sample size >= minCohortSize', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-EXACT',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const targetEvents: Event[] = [
      createEvent('ev-te-start', 'TARGET-EXACT', 'Review', 'Start', 3000, 'step-te', 80),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-EXACT',
      5000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, targetCase]
    );

    expect(result.cohort.matchingStrategy).toBe('exact');
    expect(result.cohort.sampleSize).toBe(10);
    expect(result.cohort.matchingCriteria.activity).toBe('Review');
    expect(result.cohort.matchingCriteria.priority).toBe('High');
    expect(result.cohort.matchingCriteria.complexity).toBe('Standard');
    expect(result.thresholds.medianWaitMs).not.toBeNull();
  });

  it('3. fallback cohort: falls back to activity when exact cohort is too sparse', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-FALLBACK',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'Low',
      complexity: 'Complex',
      channel: 'Portal',
      site: 'US-East',
    };

    const targetEvents: Event[] = [
      createEvent('ev-tf-start', 'TARGET-FALLBACK', 'Review', 'Start', 3000, 'step-tf', 90),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-FALLBACK',
      5000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, targetCase]
    );

    expect(result.cohort.matchingStrategy).toBe('activity_fallback');
    expect(result.cohort.sampleSize).toBe(10);
    expect(result.cohort.matchingCriteria.activity).toBe('Review');
  });

  it('4. sparse cohort: returns insufficient_evidence when total cohort sample size < minCohortSize', () => {
    const fewHistoricalCases: CaseInput[] = [
      {
        caseId: 'HIST-SPARSE-1',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      },
    ];

    const fewHistoricalEvents: Event[] = [
      createEvent('ev-s1-start', 'HIST-SPARSE-1', 'Review', 'Start', 2000, 'step-s1', 1),
      createEvent('ev-s1-end', 'HIST-SPARSE-1', 'Review', 'Complete', 2500, 'step-s1', 2),
    ];

    const targetCase: CaseInput = {
      caseId: 'TARGET-SPARSE',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const targetEvents: Event[] = [
      createEvent('ev-tsp-start', 'TARGET-SPARSE', 'Review', 'Start', 3000, 'step-tsp', 10),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-SPARSE',
      5000,
      [...fewHistoricalEvents, ...targetEvents],
      [...fewHistoricalCases, targetCase],
      { minCohortSize: 5 }
    );

    expect(result.riskLevel).toBe('insufficient_evidence');
    expect(result.basis).toContain('Insufficient historical cohort samples');
    expect(result.cohort.sampleSize).toBe(1);
    expect(result.thresholds.medianWaitMs).toBeNull();
  });

  it('5. missing metadata: handles missing or unknown priority and complexity without throwing', () => {
    const untypedCase: CaseInput = {
      caseId: 'TARGET-NO-META',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: '',
      priority: '',
      complexity: '',
      channel: '',
      site: '',
    };

    const targetEvents: Event[] = [
      createEvent('ev-tnm-start', 'TARGET-NO-META', 'Review', 'Start', 3000, 'step-tnm', 20),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-NO-META',
      5000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, untypedCase]
    );

    expect(result.caseState).toBe('processing');
    expect(result.riskLevel).not.toBe('critical');
    expect(result.cohort.matchingStrategy).toBe('activity_fallback');
  });

  it('6. in-progress case: distinguishes pending controls from confirmed violations', () => {
    const inProgressCase: CaseInput = {
      caseId: 'TARGET-IN-PROGRESS',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const inProgressEvents: Event[] = [
      createEvent('ev-ip-start', 'TARGET-IN-PROGRESS', 'Review', 'Start', 2000, 'step-ip', 30),
      createEvent('ev-ip-end', 'TARGET-IN-PROGRESS', 'Review', 'Complete', 3000, 'step-ip', 31),
    ];

    const inProgressResult = estimateHistoricalPredictiveRisk(
      'TARGET-IN-PROGRESS',
      4000,
      [...baseHistoricalEvents, ...inProgressEvents],
      [...baseHistoricalCases, inProgressCase],
      { mandatoryActivities: ['Audit'] }
    );

    expect(inProgressResult.caseState).toBe('completed');
    expect(inProgressResult.controlRisk.status).toBe('confirmed_violation');

    const activeEvents: Event[] = [
      createEvent('ev-act-start', 'TARGET-IN-PROGRESS', 'Review', 'Start', 2000, 'step-act', 40),
    ];

    const activeResult = estimateHistoricalPredictiveRisk(
      'TARGET-IN-PROGRESS',
      3000,
      [...baseHistoricalEvents, ...activeEvents],
      [...baseHistoricalCases, inProgressCase],
      { mandatoryActivities: ['Audit'] }
    );

    expect(activeResult.caseState).toBe('processing');
    expect(activeResult.controlRisk.status).toBe('pending_control');
  });

  it('7. unknown state: returns unknown state and insufficient_evidence when case does not exist at asOfMs', () => {
    const futureCase: CaseInput = {
      caseId: 'FUTURE-CASE',
      openedAtMs: 20000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const result = estimateHistoricalPredictiveRisk(
      'FUTURE-CASE',
      5000,
      baseHistoricalEvents,
      [...baseHistoricalCases, futureCase]
    );

    expect(result.caseState).toBe('unknown');
    expect(result.riskLevel).toBe('insufficient_evidence');
    expect(result.observedElapsedMs).toBeNull();
  });

  it('8. deterministic output: produces identical output across multiple evaluations with identical inputs', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-DETERMINISTIC',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const targetEvents: Event[] = [
      createEvent('ev-det-start', 'TARGET-DETERMINISTIC', 'Review', 'Start', 3000, 'step-det', 60),
    ];

    const run1 = estimateHistoricalPredictiveRisk(
      'TARGET-DETERMINISTIC',
      5000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, targetCase]
    );

    const run2 = estimateHistoricalPredictiveRisk(
      'TARGET-DETERMINISTIC',
      5000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, targetCase]
    );

    expect(run1).toEqual(run2);
  });

  it('9. source evidence linkage: links observable event IDs and historical cohort evidence IDs', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-EVIDENCE',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const targetEvents: Event[] = [
      createEvent('ev-target-specific-1', 'TARGET-EVIDENCE', 'Review', 'Start', 3000, 'step-ev', 70),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-EVIDENCE',
      5000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, targetCase]
    );

    expect(result.evidenceIds).toContain('ev-target-specific-1');
    expect(result.evidenceIds.length).toBeGreaterThan(1);
    expect(result.limitations.length).toBeGreaterThan(0);
  });

  it('10. waiting-between-steps: case between steps is waiting, not completed without terminal evidence', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-WAITING',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    // Case completed StepA, but has not reached terminal step (Review)
    const targetEvents: Event[] = [
      createEvent('ev-w-1', 'TARGET-WAITING', 'StepA', 'Start', 1200, 'step-w1', 1),
      createEvent('ev-w-2', 'TARGET-WAITING', 'StepA', 'Complete', 1500, 'step-w1', 2),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-WAITING',
      2000,
      [...baseHistoricalEvents, ...targetEvents],
      [...baseHistoricalCases, targetCase]
    );

    expect(result.caseState).toBe('waiting');
    expect(result.currentActivity).toBe('StepA');
    expect(result.observedWaitMs).toBe(700); // 200ms initial wait (1000->1200) + 500ms intermediate wait (1500->2000)
  });

  it('11. defensible terminal completion: training cohorts strictly require defensible terminal completion before cutoff', () => {
    // A case that completed an intermediate step before cutoff, but only reached terminal step AFTER cutoff
    const lateCompletingCase: CaseInput = {
      caseId: 'HIST-LATE',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const asOfMs = 5000;
    const lateEvents: Event[] = [
      createEvent('ev-l1', 'HIST-LATE', 'Intake', 'Start', 1100, 'st-1', 1),
      createEvent('ev-l2', 'HIST-LATE', 'Intake', 'Complete', 1500, 'st-1', 2),
      // Terminal Review step happens after asOfMs
      createEvent('ev-l3', 'HIST-LATE', 'Review', 'Start', 5100, 'st-2', 3),
      createEvent('ev-l4', 'HIST-LATE', 'Review', 'Complete', 6000, 'st-2', 4),
    ];

    const targetCase: CaseInput = {
      caseId: 'TARGET-CHECK',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };
    const targetEvents: Event[] = [
      createEvent('ev-t-chk', 'TARGET-CHECK', 'Review', 'Start', 2000, 'st-tc', 5),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-CHECK',
      asOfMs,
      [...baseHistoricalEvents, ...lateEvents, ...targetEvents],
      [...baseHistoricalCases, lateCompletingCase, targetCase]
    );

    // HIST-LATE must NOT be in the training cohort because it had no defensible terminal evidence at asOfMs
    expect(result.cohort.sampleSize).toBe(10); // only baseHistoricalCases
  });

  it('12. target case exclusion: target case itself is strictly excluded from historical training cohort', () => {
    // Suppose TARGET-SELF is completed at asOfMs
    const selfCase: CaseInput = {
      caseId: 'TARGET-SELF',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };
    const selfEvents: Event[] = [
      createEvent('ev-s1', 'TARGET-SELF', 'Review', 'Start', 1200, 'st-s1', 1),
      createEvent('ev-s2', 'TARGET-SELF', 'Review', 'Complete', 1800, 'st-s1', 2),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-SELF',
      5000,
      [...baseHistoricalEvents, ...selfEvents],
      [...baseHistoricalCases, selfCase]
    );

    // Cohort size must still be 10, not 11 (TARGET-SELF excluded)
    expect(result.cohort.sampleSize).toBe(10);
  });

  it('13. shuffled events invariance: shuffled events produce identical predictive risk result', () => {
    const targetCase: CaseInput = {
      caseId: 'TARGET-SHUFFLE',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };
    const targetEvents: Event[] = [
      createEvent('ev-sh-1', 'TARGET-SHUFFLE', 'Review', 'Start', 3000, 'st-sh', 50),
    ];

    const allEvents = [...baseHistoricalEvents, ...targetEvents];
    const shuffled = [...allEvents].sort(() => Math.random() - 0.5);

    const res1 = estimateHistoricalPredictiveRisk('TARGET-SHUFFLE', 5000, allEvents, [...baseHistoricalCases, targetCase]);
    const res2 = estimateHistoricalPredictiveRisk('TARGET-SHUFFLE', 5000, shuffled, [...baseHistoricalCases, targetCase]);

    expect(res2).toEqual(res1);
  });

  it('14. canonical risk response: computeHistoricalRisks produces valid RiskResponse envelope', () => {
    const response = computeHistoricalRisks('ds-risk', 5000, baseHistoricalEvents, baseHistoricalCases);
    expect(response.asOfMs).toBe(5000);
    expect(response.trainingCutoffMs).toBe(5000);
    // All ten training cases have already reached terminal completion.
    // They must remain available to train active targets, not appear as waiting.
    expect(response.risks).toHaveLength(0);
    expect(estimateHistoricalPredictiveRisk('HIST-1', 5000, baseHistoricalEvents, baseHistoricalCases).caseState).toBe('completed');

    const canonicalRisk = toCanonicalRisk(
      estimateHistoricalPredictiveRisk('HIST-1', 5000, baseHistoricalEvents, baseHistoricalCases)
    );
    expect(canonicalRisk.caseId).toBe('HIST-1');
    expect(['normal', 'watch', 'high', 'unknown']).toContain(canonicalRisk.level);
    expect(['waiting', 'processing', 'unknown']).toContain(canonicalRisk.state);
  });

  it('15. terminal duration clamping: clamps completed case duration to completion event timestamp', () => {
    const completedCase: CaseInput = {
      caseId: 'CASE-CLAMPED',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const completedEvents: Event[] = [
      createEvent('ev-cl-1', 'CASE-CLAMPED', 'Review', 'Start', 2000, 'st-cl', 1),
      createEvent('ev-cl-2', 'CASE-CLAMPED', 'Review', 'Complete', 3000, 'st-cl', 2),
    ];

    // Evaluate at asOfMs = 10000 (7000ms after completion)
    const result = estimateHistoricalPredictiveRisk(
      'CASE-CLAMPED',
      10000,
      [...baseHistoricalEvents, ...completedEvents],
      [...baseHistoricalCases, completedCase]
    );

    expect(result.caseState).toBe('completed');
    // Duration must be clamped to 3000 - 1000 = 2000ms, NOT 10000 - 1000 = 9000ms
    expect(result.observedElapsedMs).toBe(2000);
    expect(result.observedWaitMs).toBe(1000); // 1000 to 2000 wait
    expect(result.observedActiveDurationMs).toBe(1000); // 2000 to 3000 active
  });

  it('16. start-only pending controls: in-progress activity with only Start event remains pending_control', () => {
    const activeCase: CaseInput = {
      caseId: 'CASE-START-ONLY',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const activeEvents: Event[] = [
      createEvent('ev-so-1', 'CASE-START-ONLY', 'Audit', 'Start', 2000, 'st-so', 1),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'CASE-START-ONLY',
      3000,
      [...baseHistoricalEvents, ...activeEvents],
      [...baseHistoricalCases, activeCase],
      { mandatoryActivities: ['Audit'] }
    );

    expect(result.caseState).toBe('processing');
    expect(result.controlRisk.status).toBe('pending_control');
    expect(result.controlRisk.details).toContain('mandatory controls started and pending completion: Audit');
    expect(result.riskLevel).not.toBe('critical');
  });

  it('17. prefix invariance: identical timestamps order Start before Complete deterministically', () => {
    const targetCase: CaseInput = {
      caseId: 'CASE-PREFIX',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    // Start and Complete at the exact same millisecond
    const evStart = createEvent('ev-pr-1', 'CASE-PREFIX', 'Review', 'Start', 2000, 'st-pr', 1);
    const evComplete = createEvent('ev-pr-2', 'CASE-PREFIX', 'Review', 'Complete', 2000, 'st-pr', 2);

    // Pass in reverse order: Complete then Start
    const resReverse = estimateHistoricalPredictiveRisk(
      'CASE-PREFIX',
      3000,
      [...baseHistoricalEvents, evComplete, evStart],
      [...baseHistoricalCases, targetCase]
    );

    // Pass in normal order: Start then Complete
    const resNormal = estimateHistoricalPredictiveRisk(
      'CASE-PREFIX',
      3000,
      [...baseHistoricalEvents, evStart, evComplete],
      [...baseHistoricalCases, targetCase]
    );

    expect(resReverse).toEqual(resNormal);
    expect(resReverse.caseState).toBe('completed');
  });

  it('18. sample sufficiency: falls back to overall dataset cohort when activity cohort < 5', () => {
    // 5 historical cases of different activities
    const variedHistoricalCases: CaseInput[] = Array.from({ length: 6 }, (_, i) => ({
      caseId: `VAR-${i + 1}`,
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    }));

    const variedHistoricalEvents: Event[] = [];
    variedHistoricalCases.forEach((c, idx) => {
      const act = `Activity-${idx + 1}`;
      variedHistoricalEvents.push(
        createEvent(`ev-v-${idx}-1`, c.caseId, act, 'Start', 2000, `st-${idx}`, idx * 2 + 1),
        createEvent(`ev-v-${idx}-2`, c.caseId, act, 'Complete', 2500 + idx * 100, `st-${idx}`, idx * 2 + 2)
      );
    });

    const targetCase: CaseInput = {
      caseId: 'TARGET-FALLBACK-TEST',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    // Target is on Activity-1 (which has only 1 historical completed case, < minCohortSize 5)
    const targetEvents: Event[] = [
      createEvent('ev-tf-test-1', 'TARGET-FALLBACK-TEST', 'Activity-1', 'Start', 3000, 'st-tf', 50),
    ];

    const result = estimateHistoricalPredictiveRisk(
      'TARGET-FALLBACK-TEST',
      4000,
      [...variedHistoricalEvents, ...targetEvents],
      [...variedHistoricalCases, targetCase],
      {
        terminalActivities: [
          'Activity-1',
          'Activity-2',
          'Activity-3',
          'Activity-4',
          'Activity-5',
          'Activity-6',
        ],
      }
    );

    // Activity-1 exact count is 1 < 5, but overall completed dataset has 6 cases >= 5
    expect(result.cohort.matchingStrategy).toBe('overall_fallback');
    expect(result.cohort.sampleSize).toBe(6);
    expect(result.thresholds.medianWaitMs).not.toBeNull();
    expect(result.thresholds.p75WaitMs).not.toBeNull();
    expect(result.thresholds.p90WaitMs).not.toBeNull();

    const canonical = toCanonicalRisk(result);
    expect(canonical.cohort).toBe('Overall Dataset Cohort');
    expect(canonical.p75).not.toBeNull();
    expect(canonical.p90).not.toBeNull();
  });
});
