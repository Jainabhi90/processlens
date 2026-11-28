import { describe, it, expect } from 'vitest';
import type { Event, CaseInput } from '../../../src/contracts';
import { estimateHistoricalPredictiveRisk } from '../../../src/intelligence/prediction';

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
});
