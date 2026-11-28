import { describe, it, expect } from 'vitest';
import type { Event, CaseInput, SOPStep, NormalizedDataset } from '../../src/contracts';
import {
  riskResponseSchema,
  replaySnapshotSchema,
  replayTimelineSchema,
} from '../../src/contracts';
import {
  estimateHistoricalPredictiveRisk,
  extractHistoricalCompletedCases,
  computeDatasetHistoricalRisks,
} from '../../src/intelligence/prediction';
import {
  buildReplayTimeline,
  computeReplayTimeline,
  computeCanonicalReplaySnapshot,
  computeReplaySnapshotAtCursor,
  ReplayController,
} from '../../src/intelligence/replay';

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
    actorId: 'user-hist',
    department: 'Operations',
    system: 'SysA',
    stepInstance,
    sourceRow,
  };
}

describe('I5-I6 Historical Engine Backend Regressions', () => {
  const sampleSOP: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Review', control: 'Mandatory' },
    { route: 'Standard', sequence: 3, activity: 'Approval', control: 'Required' },
  ];

  const baseCompletedCases: CaseInput[] = Array.from({ length: 10 }, (_, i) => ({
    caseId: `HIST-C-${i + 1}`,
    openedAtMs: 1000,
    status: 'Completed',
    routeAuthorization: 'Standard',
    priority: 'High',
    complexity: 'Standard',
    channel: 'Portal',
    site: 'US-East',
  }));

  const baseCompletedEvents: Event[] = [];
  baseCompletedCases.forEach((c, idx) => {
    const t0 = 2000 + idx * 100;
    baseCompletedEvents.push(
      createEvent(`ev-h-${idx}-1s`, c.caseId, 'Intake', 'Start', t0, `step-${c.caseId}-1`, idx * 6 + 1),
      createEvent(`ev-h-${idx}-1c`, c.caseId, 'Intake', 'Complete', t0 + 200, `step-${c.caseId}-1`, idx * 6 + 2),
      createEvent(`ev-h-${idx}-2s`, c.caseId, 'Review', 'Start', t0 + 400, `step-${c.caseId}-2`, idx * 6 + 3),
      createEvent(`ev-h-${idx}-2c`, c.caseId, 'Review', 'Complete', t0 + 600, `step-${c.caseId}-2`, idx * 6 + 4),
      createEvent(`ev-h-${idx}-3s`, c.caseId, 'Approval', 'Start', t0 + 800, `step-${c.caseId}-3`, idx * 6 + 5),
      createEvent(`ev-h-${idx}-3c`, c.caseId, 'Approval', 'Complete', t0 + 1000, `step-${c.caseId}-3`, idx * 6 + 6)
    );
  });

  describe('1. Between-step waiting and false completion prevention', () => {
    it('accurately identifies between-step waiting as state "waiting" and NOT "completed"', () => {
      const caseA: CaseInput = {
        caseId: 'CASE-WAIT',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const eventsA: Event[] = [
        createEvent('ev-w-1', 'CASE-WAIT', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-w-2', 'CASE-WAIT', 'Intake', 'Complete', 1500, 's1', 2),
        // Waiting between 1500 and 2500
        createEvent('ev-w-3', 'CASE-WAIT', 'Review', 'Start', 2500, 's2', 3),
        createEvent('ev-w-4', 'CASE-WAIT', 'Review', 'Complete', 3000, 's2', 4),
      ];

      // At cursor = 2000 (between Intake completion 1500 and Review start 2500)
      const cursor = 2000;
      const replaySnap = computeReplaySnapshotAtCursor(
        'ds-test',
        eventsA,
        [caseA],
        cursor
      );

      const caseState = replaySnap.cases['CASE-WAIT'];
      expect(caseState.state).toBe('waiting');
      expect(caseState.currentActivity).toBeNull();
      // Total elapsed: 2000 - 1000 = 1000 ms. Active: 1500 - 1200 = 300 ms. Observed wait: 700 ms.
      expect(caseState.observedElapsedMs).toBe(1000);
      expect(caseState.observedActiveDurationMs).toBe(300);
      expect(caseState.observedWaitMs).toBe(700);
      expect(replaySnap.counts.waiting).toBe(1);
      expect(replaySnap.counts.completed).toBe(0);

      // Prediction engine assessment at cursor 2000
      const riskAssessment = estimateHistoricalPredictiveRisk(
        'CASE-WAIT',
        cursor,
        [...baseCompletedEvents, ...eventsA],
        [...baseCompletedCases, caseA]
      );
      expect(riskAssessment.caseState).toBe('waiting');
    });

    it('transitions from waiting to active to completed across timeline progression', () => {
      const caseA: CaseInput = {
        caseId: 'CASE-LIFECYCLE',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const eventsA: Event[] = [
        createEvent('ev-l-1', 'CASE-LIFECYCLE', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-l-2', 'CASE-LIFECYCLE', 'Intake', 'Complete', 1500, 's1', 2),
        createEvent('ev-l-3', 'CASE-LIFECYCLE', 'Approval', 'Start', 2500, 's2', 3),
        createEvent('ev-l-4', 'CASE-LIFECYCLE', 'Approval', 'Complete', 3000, 's2', 4),
      ];

      // t=1100: queued/waiting before first start
      const s1100 = computeReplaySnapshotAtCursor('ds-test', eventsA, [caseA], 1100);
      expect(s1100.cases['CASE-LIFECYCLE'].state).toBe('queued');

      // t=1300: active in Intake
      const s1300 = computeReplaySnapshotAtCursor('ds-test', eventsA, [caseA], 1300);
      expect(s1300.cases['CASE-LIFECYCLE'].state).toBe('active');
      expect(s1300.cases['CASE-LIFECYCLE'].currentActivity).toBe('Intake');

      // t=1800: waiting between Intake and Approval
      const s1800 = computeReplaySnapshotAtCursor('ds-test', eventsA, [caseA], 1800);
      expect(s1800.cases['CASE-LIFECYCLE'].state).toBe('waiting');
      expect(s1800.cases['CASE-LIFECYCLE'].currentActivity).toBeNull();

      // t=2700: active in Approval
      const s2700 = computeReplaySnapshotAtCursor('ds-test', eventsA, [caseA], 2700);
      expect(s2700.cases['CASE-LIFECYCLE'].state).toBe('active');
      expect(s2700.cases['CASE-LIFECYCLE'].currentActivity).toBe('Approval');

      // t=3200: completed
      const s3200 = computeReplaySnapshotAtCursor('ds-test', eventsA, [caseA], 3200);
      expect(s3200.cases['CASE-LIFECYCLE'].state).toBe('completed');
      expect(s3200.cases['CASE-LIFECYCLE'].currentActivity).toBe('Approval');
    });
  });

  describe('2. Historical training cutoff correctness', () => {
    it('strictly excludes in-flight or waiting cases from historical completed training cohort', () => {
      const ongoingCase: CaseInput = {
        caseId: 'CASE-ONGOING',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const ongoingEvents: Event[] = [
        createEvent('ev-og-1', 'CASE-ONGOING', 'Intake', 'Start', 2000, 'og1', 1),
        createEvent('ev-og-2', 'CASE-ONGOING', 'Intake', 'Complete', 2500, 'og1', 2),
        // Finishes in the future at 6000
        createEvent('ev-og-3', 'CASE-ONGOING', 'Approval', 'Start', 5000, 'og2', 3),
        createEvent('ev-og-4', 'CASE-ONGOING', 'Approval', 'Complete', 6000, 'og2', 4),
      ];

      // Cutoff T = 4000: CASE-ONGOING completed Intake at 2500, but has events at 5000 & 6000
      const completedAt4000 = extractHistoricalCompletedCases(
        [...baseCompletedEvents, ...ongoingEvents],
        [...baseCompletedCases, ongoingCase],
        4000
      );

      const completedIds = completedAt4000.map((c) => c.caseId);
      expect(completedIds).not.toContain('CASE-ONGOING');
      expect(completedIds).toHaveLength(10); // only baseCompletedCases

      // At Cutoff T = 7000: CASE-ONGOING has completely finished
      const completedAt7000 = extractHistoricalCompletedCases(
        [...baseCompletedEvents, ...ongoingEvents],
        [...baseCompletedCases, ongoingCase],
        7000
      );
      expect(completedAt7000.map((c) => c.caseId)).toContain('CASE-ONGOING');
    });

    it('excludes cases with status "In progress" or "Unknown" from completed training cohort', () => {
      const inProgressCase: CaseInput = {
        caseId: 'CASE-IN-PROG',
        openedAtMs: 1000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const inProgressEvents: Event[] = [
        createEvent('ev-ip-1', 'CASE-IN-PROG', 'Intake', 'Start', 2000, 'ip1', 1),
        createEvent('ev-ip-2', 'CASE-IN-PROG', 'Intake', 'Complete', 2500, 'ip1', 2),
      ];

      const completed = extractHistoricalCompletedCases(
        inProgressEvents,
        [inProgressCase],
        5000
      );
      expect(completed).toHaveLength(0);
    });

    it('strictly excludes target case from its own training cohort', () => {
      const targetCase = baseCompletedCases[0];
      const completed = extractHistoricalCompletedCases(
        baseCompletedEvents,
        baseCompletedCases,
        5000,
        { targetCaseId: targetCase.caseId }
      );
      expect(completed.map((c) => c.caseId)).not.toContain(targetCase.caseId);
      expect(completed).toHaveLength(9);
    });
  });

  describe('3. Shuffled and reversed event invariance', () => {
    it('produces identical timeline and snapshot regardless of event input order', () => {
      const caseA: CaseInput = {
        caseId: 'CASE-SHUFFLE',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const chronologicalEvents: Event[] = [
        createEvent('ev-s-1', 'CASE-SHUFFLE', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-s-2', 'CASE-SHUFFLE', 'Intake', 'Complete', 1500, 's1', 2),
        createEvent('ev-s-3', 'CASE-SHUFFLE', 'Review', 'Start', 1800, 's2', 3),
        createEvent('ev-s-4', 'CASE-SHUFFLE', 'Review', 'Complete', 2200, 's2', 4),
      ];

      const reversedEvents = [...chronologicalEvents].reverse();
      const shuffledEvents = [chronologicalEvents[2], chronologicalEvents[0], chronologicalEvents[3], chronologicalEvents[1]];

      const timelineChronological = buildReplayTimeline(chronologicalEvents, [caseA]);
      const timelineReversed = buildReplayTimeline(reversedEvents, [caseA]);
      const timelineShuffled = buildReplayTimeline(shuffledEvents, [caseA]);

      expect(timelineReversed).toEqual(timelineChronological);
      expect(timelineShuffled).toEqual(timelineChronological);

      const snapChronological = computeReplaySnapshotAtCursor('ds-test', chronologicalEvents, [caseA], 2000);
      const snapReversed = computeReplaySnapshotAtCursor('ds-test', reversedEvents, [caseA], 2000);
      const snapShuffled = computeReplaySnapshotAtCursor('ds-test', shuffledEvents, [caseA], 2000);

      expect(snapReversed).toEqual(snapChronological);
      expect(snapShuffled).toEqual(snapChronological);
    });
  });

  describe('4. Future-event mutation resistance', () => {
    it('ensures mutations to future events after asOfMs do not alter historical assessment', () => {
      const targetCase: CaseInput = {
        caseId: 'TARGET-MUTATE',
        openedAtMs: 1000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const pastEvents: Event[] = [
        createEvent('ev-p-1', 'TARGET-MUTATE', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-p-2', 'TARGET-MUTATE', 'Intake', 'Complete', 1500, 's1', 2),
      ];

      const cutoff = 2000;

      // Baseline run with only past events
      const baselineRisk = estimateHistoricalPredictiveRisk(
        'TARGET-MUTATE',
        cutoff,
        [...baseCompletedEvents, ...pastEvents],
        [...baseCompletedCases, targetCase],
        { sop: sampleSOP }
      );

      // Run with future events occurring at t=5000 and t=8000
      const futureEvents: Event[] = [
        createEvent('ev-f-1', 'TARGET-MUTATE', 'Review', 'Start', 5000, 's2', 3),
        createEvent('ev-f-2', 'TARGET-MUTATE', 'Review', 'Complete', 6000, 's2', 4),
        createEvent('ev-f-3', 'TARGET-MUTATE', 'Approval', 'Start', 7000, 's3', 5),
      ];

      const riskWithFuture = estimateHistoricalPredictiveRisk(
        'TARGET-MUTATE',
        cutoff,
        [...baseCompletedEvents, ...pastEvents, ...futureEvents],
        [...baseCompletedCases, targetCase],
        { sop: sampleSOP }
      );

      // Mutated future run (change future timestamps, names, rows)
      const mutatedFutureEvents: Event[] = [
        createEvent('ev-f-1-mutated', 'TARGET-MUTATE', 'Audit', 'Start', 9000, 's2', 10),
        createEvent('ev-f-2-mutated', 'TARGET-MUTATE', 'Audit', 'Complete', 10000, 's2', 11),
      ];

      const riskWithMutatedFuture = estimateHistoricalPredictiveRisk(
        'TARGET-MUTATE',
        cutoff,
        [...baseCompletedEvents, ...pastEvents, ...mutatedFutureEvents],
        [...baseCompletedCases, targetCase],
        { sop: sampleSOP }
      );

      expect(riskWithFuture.caseState).toBe(baselineRisk.caseState);
      expect(riskWithFuture.observedWaitMs).toBe(baselineRisk.observedWaitMs);
      expect(riskWithFuture.observedElapsedMs).toBe(baselineRisk.observedElapsedMs);
      expect(riskWithFuture.riskLevel).toBe(baselineRisk.riskLevel);
      expect(riskWithFuture.thresholds).toEqual(baselineRisk.thresholds);

      expect(riskWithMutatedFuture.caseState).toBe(baselineRisk.caseState);
      expect(riskWithMutatedFuture.observedWaitMs).toBe(baselineRisk.observedWaitMs);
      expect(riskWithMutatedFuture.observedElapsedMs).toBe(baselineRisk.observedElapsedMs);
      expect(riskWithMutatedFuture.riskLevel).toBe(baselineRisk.riskLevel);
    });
  });

  describe('5. Ambiguous terminal state and valid terminal completion', () => {
    it('does not mark a case completed if terminal activity of SOP route was not reached', () => {
      const incompleteCase: CaseInput = {
        caseId: 'CASE-INCOMPLETE-SOP',
        openedAtMs: 1000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      // SOP has 3 steps: Intake -> Review -> Approval (terminal).
      // Case only performed Intake and Review.
      const events: Event[] = [
        createEvent('ev-inc-1', 'CASE-INCOMPLETE-SOP', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-inc-2', 'CASE-INCOMPLETE-SOP', 'Intake', 'Complete', 1500, 's1', 2),
        createEvent('ev-inc-3', 'CASE-INCOMPLETE-SOP', 'Review', 'Start', 2000, 's2', 3),
        createEvent('ev-inc-4', 'CASE-INCOMPLETE-SOP', 'Review', 'Complete', 2500, 's2', 4),
      ];

      // At t = 4000: Review completed, but Approval was never performed.
      const snap = computeCanonicalReplaySnapshot(
        'ds-sop',
        events,
        [incompleteCase],
        4000,
        sampleSOP
      );

      const targetReplayCase = snap.cases.find((c) => c.caseId === 'CASE-INCOMPLETE-SOP')!;
      expect(targetReplayCase.state).toBe('waiting');
      expect(snap.counts.completed).toBe(0);
      expect(snap.counts.waiting).toBe(1);
    });

    it('marks case completed when terminal activity of SOP is observed', () => {
      const completedCase: CaseInput = {
        caseId: 'CASE-COMPLETED-SOP',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const events: Event[] = [
        createEvent('ev-comp-1', 'CASE-COMPLETED-SOP', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-comp-2', 'CASE-COMPLETED-SOP', 'Intake', 'Complete', 1500, 's1', 2),
        createEvent('ev-comp-3', 'CASE-COMPLETED-SOP', 'Review', 'Start', 2000, 's2', 3),
        createEvent('ev-comp-4', 'CASE-COMPLETED-SOP', 'Review', 'Complete', 2500, 's2', 4),
        createEvent('ev-comp-5', 'CASE-COMPLETED-SOP', 'Approval', 'Start', 3000, 's3', 5),
        createEvent('ev-comp-6', 'CASE-COMPLETED-SOP', 'Approval', 'Complete', 3500, 's3', 6),
      ];

      const snap = computeCanonicalReplaySnapshot(
        'ds-sop',
        events,
        [completedCase],
        4000,
        sampleSOP
      );

      const targetReplayCase = snap.cases.find((c) => c.caseId === 'CASE-COMPLETED-SOP')!;
      expect(targetReplayCase.state).toBe('completed');
      expect(snap.counts.completed).toBe(1);
      expect(snap.counts.waiting).toBe(0);
    });
  });

  describe('6. Zero-duration start before complete at identical timestamp', () => {
    it('orders Start strictly before Complete for zero-duration events at same tsMs', () => {
      const zeroDurationEvents: Event[] = [
        createEvent('ev-comp-zero', 'CASE-ZD', 'AutoApproval', 'Complete', 5000, 'zd-1', 2),
        createEvent('ev-start-zero', 'CASE-ZD', 'AutoApproval', 'Start', 5000, 'zd-1', 1),
      ];

      const timeline = buildReplayTimeline(zeroDurationEvents, []);
      expect(timeline[0].kind).toBe('Start');
      expect(timeline[0].id).toBe('ev-start-zero');
      expect(timeline[1].kind).toBe('Complete');
      expect(timeline[1].id).toBe('ev-comp-zero');
    });
  });

  describe('7. Backwards seek determinism', () => {
    it('yields identical state snapshots when seeking forward and backward', () => {
      const caseA: CaseInput = {
        caseId: 'CASE-SEEK',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      };

      const events: Event[] = [
        createEvent('ev-sk-1', 'CASE-SEEK', 'Intake', 'Start', 1200, 's1', 1),
        createEvent('ev-sk-2', 'CASE-SEEK', 'Intake', 'Complete', 1500, 's1', 2),
        createEvent('ev-sk-3', 'CASE-SEEK', 'Review', 'Start', 2000, 's2', 3),
        createEvent('ev-sk-4', 'CASE-SEEK', 'Review', 'Complete', 2500, 's2', 4),
      ];

      const controller = new ReplayController('ds-seek', events, [caseA]);

      // Seek forward: 1000 -> 1800 -> 3000
      controller.seek(1800);
      const snapForward1800 = controller.getSnapshot();

      controller.seek(3000);
      const snap3000 = controller.getSnapshot();
      expect(snap3000.cases['CASE-SEEK'].state).toBe('completed');

      // Seek backward: 3000 -> 1800
      const snapBackward1800 = controller.seek(1800);
      expect(snapBackward1800).toEqual(snapForward1800);

      // Seek backward: 1800 -> 1000
      const snapBackward1000 = controller.seek(1000);
      const snapDirect1000 = computeReplaySnapshotAtCursor('ds-seek', events, [caseA], 1000);
      expect(snapBackward1000).toEqual(snapDirect1000);

      controller.destroy();
    });
  });

  describe('8. Typed response contract validation for AG-04', () => {
    it('validates RiskResponse against canonical Zod schema', () => {
      const dummyDataset: NormalizedDataset = {
        datasetId: 'ds-contract-test',
        schemaVersion: '2',
        inputHash: 'hash123',
        scenario: 'Procure_to_Pay',
        cases: baseCompletedCases,
        events: baseCompletedEvents,
        sop: sampleSOP,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      };

      const riskResponse = computeDatasetHistoricalRisks(dummyDataset, 2500);
      const parsed = riskResponseSchema.safeParse(riskResponse);
      expect(parsed.success).toBe(true);
      expect(riskResponse.asOfMs).toBe(2500);
      expect(riskResponse.trainingCutoffMs).toBe(2500);
      expect(Array.isArray(riskResponse.risks)).toBe(true);
      expect(Array.isArray(riskResponse.findings)).toBe(true);
      expect(Array.isArray(riskResponse.limitations)).toBe(true);
    });

    it('validates ReplaySnapshot against canonical Zod schema', () => {
      const replaySnap = computeCanonicalReplaySnapshot(
        'ds-contract-test',
        baseCompletedEvents,
        baseCompletedCases,
        2500,
        sampleSOP
      );

      const parsed = replaySnapshotSchema.safeParse(replaySnap);
      expect(parsed.success).toBe(true);
      expect(replaySnap.asOfMs).toBe(2500);
      expect(replaySnap.counts).toHaveProperty('waiting');
      expect(replaySnap.counts).toHaveProperty('processing');
      expect(replaySnap.counts).toHaveProperty('completed');
      expect(replaySnap.counts).toHaveProperty('unknown');
    });

    it('validates ReplayTimeline against canonical Zod schema', () => {
      const timeline = computeReplayTimeline(
        'ds-contract-test',
        baseCompletedEvents,
        baseCompletedCases
      );

      const parsed = replayTimelineSchema.safeParse(timeline);
      expect(parsed.success).toBe(true);
      expect(timeline.datasetId).toBe('ds-contract-test');
      expect(timeline.minMs).toBe(1000);
      expect(timeline.maxMs).toBeGreaterThan(1000);
      expect(Array.isArray(timeline.entries)).toBe(true);
    });
  });
});
