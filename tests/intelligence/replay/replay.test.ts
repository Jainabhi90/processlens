import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Event, CaseInput } from '../../../src/contracts';
import {
  buildReplayTimeline,
  computeReplaySnapshotAtCursor,
  ReplayController,
  buildCanonicalReplaySnapshot,
  buildCanonicalReplayTimeline,
} from '../../../src/intelligence/replay';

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

describe('AR-07: Historical Digital Twin and Replay Core', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const sampleCases: CaseInput[] = [
    {
      caseId: 'CASE-1',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    },
    {
      caseId: 'CASE-2',
      openedAtMs: 2000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'Low',
      complexity: 'Complex',
      channel: 'Email',
      site: 'US-West',
    },
  ];

  const sampleEvents: Event[] = [
    createEvent('ev-10', 'CASE-1', 'Intake', 'Start', 1200, 'step-1', 1),
    createEvent('ev-11', 'CASE-1', 'Intake', 'Complete', 1500, 'step-1', 2),
    createEvent('ev-12', 'CASE-1', 'Review', 'Start', 1800, 'step-2', 3),
    createEvent('ev-13', 'CASE-1', 'Review', 'Complete', 2200, 'step-2', 4),
    createEvent('ev-20', 'CASE-2', 'Intake', 'Start', 2500, 'step-3', 5),
  ];

  it('1. deterministic event ordering: orders timeline strictly by timestamp with stable event-ID tie-breaking', () => {
    const unorderedEvents: Event[] = [
      createEvent('ev-b', 'CASE-1', 'Intake', 'Start', 1000, 'step-b', 2),
      createEvent('ev-a', 'CASE-1', 'Intake', 'Start', 1000, 'step-a', 1),
    ];
    const testCases: CaseInput[] = [
      {
        caseId: 'CASE-1',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      },
    ];

    const timeline = buildReplayTimeline(unorderedEvents, testCases);
    expect(timeline.length).toBe(3);
    expect(timeline[0].type).toBe('case_opened');
    expect(timeline[0].id).toBe('open-CASE-1');
    expect(timeline[1].id).toBe('ev-a');
    expect(timeline[2].id).toBe('ev-b');
  });

  it('2. same cursor produces identical state: pure determinism across multiple runs', () => {
    const cursor = 1600;
    const snap1 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, cursor);
    const snap2 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, cursor);

    expect(snap1).toEqual(snap2);
    expect(snap1.cursorMs).toBe(1600);
    expect(snap1.cases['CASE-1'].state).toBe('waiting');
    expect(snap1.cases['CASE-2'].state).toBe('unknown');
  });

  it('3. future events do not affect earlier state: strict as-of isolation', () => {
    const cursor = 1400;
    const initialEvents = sampleEvents.slice(0, 2);
    const snapWithoutFuture = computeReplaySnapshotAtCursor('test-ds', initialEvents, sampleCases, cursor);

    const snapWithFuture = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, cursor);

    expect(snapWithoutFuture.cases['CASE-1']).toEqual(snapWithFuture.cases['CASE-1']);
    expect(snapWithFuture.cases['CASE-1'].state).toBe('active');
    expect(snapWithFuture.cases['CASE-1'].currentActivity).toBe('Intake');
    expect(snapWithFuture.cases['CASE-1'].evidenceIds).toEqual(['ev-10']);
    expect(snapWithFuture.cases['CASE-1'].evidenceIds).not.toContain('ev-11');
    expect(snapWithFuture.cases['CASE-1'].evidenceIds).not.toContain('ev-12');
  });

  it('4. final status is not used before observed evidence: never prematurely marks completed', () => {
    const cursor = 1100;
    const snap = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, cursor);

    expect(sampleCases[0].status).toBe('Completed');
    expect(snap.cases['CASE-1'].state).toBe('queued');
    expect(snap.cases['CASE-1'].completedActivities).toEqual([]);
    expect(snap.cases['CASE-1'].observedElapsedMs).toBe(100);
  });

  it('5. queued/active/completed/unknown transitions: accurately reflects lifecycle evolution over time', () => {
    const t500 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 500);
    expect(t500.cases['CASE-1'].state).toBe('unknown');

    const t1000 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 1000);
    expect(t1000.cases['CASE-1'].state).toBe('queued');

    const t1300 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 1300);
    expect(t1300.cases['CASE-1'].state).toBe('active');
    expect(t1300.cases['CASE-1'].currentActivity).toBe('Intake');

    const t1600 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 1600);
    expect(t1600.cases['CASE-1'].state).toBe('waiting');
    expect(t1600.cases['CASE-1'].completedActivities).toEqual(['Intake']);

    const t2000 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 2000);
    expect(t2000.cases['CASE-1'].state).toBe('active');
    expect(t2000.cases['CASE-1'].currentActivity).toBe('Review');

    const t2300 = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 2300);
    expect(t2300.cases['CASE-1'].state).toBe('completed');
    expect(t2300.cases['CASE-1'].completedActivities).toEqual(['Intake', 'Review']);
  });

  it('6. backwards seeking rebuilds state correctly: seeking forward then backward yields identical snapshot', () => {
    const controller = new ReplayController('test-ds', sampleEvents, sampleCases);

    const initial = controller.getSnapshot();
    expect(initial.cursorMs).toBe(1000);

    controller.seek(2200);
    const forwardSnap = controller.getSnapshot();
    expect(forwardSnap.cursorMs).toBe(2200);
    expect(forwardSnap.cases['CASE-1'].state).toBe('completed');

    const backwardSnap = controller.seek(1300);
    expect(backwardSnap.cursorMs).toBe(1300);
    expect(backwardSnap.cases['CASE-1'].state).toBe('active');
    expect(backwardSnap.cases['CASE-1'].currentActivity).toBe('Intake');
    expect(backwardSnap.cases['CASE-2'].state).toBe('unknown');

    const directSnap = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 1300);
    expect(backwardSnap).toEqual(directSnap);

    controller.destroy();
  });

  it('7. dataset change resets replay: re-initializes cursors and unloads old case state', () => {
    const controller = new ReplayController('test-ds', sampleEvents, sampleCases);
    controller.seek(2000);

    const newCases: CaseInput[] = [
      {
        caseId: 'NEW-CASE',
        openedAtMs: 5000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Web',
        site: 'EU-West',
      },
    ];
    const newEvents: Event[] = [
      createEvent('ev-new-1', 'NEW-CASE', 'Register', 'Start', 5100, 'st-1', 1),
    ];

    const resetSnap = controller.switchDataset('new-ds', newEvents, newCases);
    expect(resetSnap.datasetId).toBe('new-ds');
    expect(resetSnap.cursorMs).toBe(5000);
    expect(resetSnap.minTsMs).toBe(5000);
    expect(resetSnap.cases['CASE-1']).toBeUndefined();
    expect(resetSnap.cases['NEW-CASE']).toBeDefined();
    expect(resetSnap.cases['NEW-CASE'].state).toBe('queued');

    controller.destroy();
  });

  it('8. duplicate timestamps use stable event-ID ordering', () => {
    const eventsSameTs: Event[] = [
      createEvent('ev-z', 'CASE-1', 'Audit', 'Start', 3000, 'step-z', 10),
      createEvent('ev-a', 'CASE-1', 'Review', 'Start', 3000, 'step-a', 11),
      createEvent('ev-m', 'CASE-1', 'Verify', 'Start', 3000, 'step-m', 12),
    ];

    const timeline = buildReplayTimeline(eventsSameTs, []);
    expect(timeline.map((item) => item.id)).toEqual(['ev-a', 'ev-m', 'ev-z']);
  });

  it('9. incomplete lifecycle remains unknown when case not opened and no valid start', () => {
    const untypedCase: CaseInput = {
      caseId: 'ORPHAN-CASE',
      openedAtMs: null,
      status: 'Unknown',
      routeAuthorization: '',
      priority: '',
      complexity: '',
      channel: '',
      site: '',
    };

    const snap = computeReplaySnapshotAtCursor('test-ds', [], [untypedCase], 5000);
    expect(snap.cases['ORPHAN-CASE'].state).toBe('unknown');
    expect(snap.cases['ORPHAN-CASE'].observedElapsedMs).toBeNull();
  });

  it('10. timer cleanup and playback controls: supports play, pause, reset, speeds and clears interval', () => {
    let notifiedCount = 0;
    const controller = new ReplayController(
      'test-ds',
      sampleEvents,
      sampleCases,
      undefined,
      () => {
        notifiedCount++;
      }
    );

    expect(controller.getPlaybackStatus()).toBe('stopped');
    expect(controller.getSpeed()).toBe(1);

    controller.setSpeed(2);
    expect(controller.getSpeed()).toBe(2);

    controller.play(100, 200);
    expect(controller.getPlaybackStatus()).toBe('playing');

    vi.advanceTimersByTime(300);
    expect(notifiedCount).toBe(3);
    expect(controller.getSnapshot().cursorMs).toBe(1600);

    controller.pause();
    expect(controller.getPlaybackStatus()).toBe('paused');
    const pausedCursor = controller.getSnapshot().cursorMs;

    vi.advanceTimersByTime(200);
    expect(controller.getSnapshot().cursorMs).toBe(pausedCursor);

    controller.reset();
    expect(controller.getPlaybackStatus()).toBe('stopped');
    expect(controller.getSnapshot().cursorMs).toBe(1000);

    controller.destroy();
    expect(controller.getPlaybackStatus()).toBe('stopped');
  });

  it('11. a case waiting between completed steps is waiting, not completed without terminal evidence', () => {
    const multiStepCase: CaseInput = {
      caseId: 'CASE-MULTI',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Web',
      site: 'SiteA',
    };
    const multiStepEvents: Event[] = [
      createEvent('ev-m1', 'CASE-MULTI', 'StepA', 'Start', 1100, 'si-1', 1),
      createEvent('ev-m2', 'CASE-MULTI', 'StepA', 'Complete', 1500, 'si-1', 2),
      createEvent('ev-m3', 'CASE-MULTI', 'Review', 'Start', 2000, 'si-2', 3),
      createEvent('ev-m4', 'CASE-MULTI', 'Review', 'Complete', 2500, 'si-2', 4),
    ];

    // Cursor between StepA and Review: Case is waiting between steps
    const snapWaiting = computeReplaySnapshotAtCursor('ds-1', multiStepEvents, [multiStepCase], 1800);
    expect(snapWaiting.cases['CASE-MULTI'].state).toBe('waiting');
    expect(snapWaiting.cases['CASE-MULTI'].currentActivity).toBe('StepA');
    expect(snapWaiting.cases['CASE-MULTI'].completedActivities).toEqual(['StepA']);

    // Cursor after terminal step (Review): Case is completed
    const snapCompleted = computeReplaySnapshotAtCursor('ds-1', multiStepEvents, [multiStepCase], 2600);
    expect(snapCompleted.cases['CASE-MULTI'].state).toBe('completed');
    expect(snapCompleted.cases['CASE-MULTI'].completedActivities).toEqual(['StepA', 'Review']);
  });

  it('12. shuffled events produce identical snapshot and timeline', () => {
    const shuffled = [...sampleEvents].sort(() => Math.random() - 0.5);
    const snapOriginal = computeReplaySnapshotAtCursor('test-ds', sampleEvents, sampleCases, 1800);
    const snapShuffled = computeReplaySnapshotAtCursor('test-ds', shuffled, sampleCases, 1800);

    expect(snapShuffled).toEqual(snapOriginal);

    const timelineOriginal = buildReplayTimeline(sampleEvents, sampleCases);
    const timelineShuffled = buildReplayTimeline(shuffled, sampleCases);
    expect(timelineShuffled).toEqual(timelineOriginal);
  });

  it('13. empty cohorts and empty events return valid replay objects without error', () => {
    const snapEmpty = computeReplaySnapshotAtCursor('empty-ds', [], [], 1000);
    expect(snapEmpty.totalEventsCount).toBe(0);
    expect(snapEmpty.activeCasesCount).toBe(0);
    expect(snapEmpty.cases).toEqual({});

    const canonicalEmpty = buildCanonicalReplaySnapshot('empty-ds', [], [], 1000);
    expect(canonicalEmpty.cases).toEqual([]);
    expect(canonicalEmpty.counts.waiting).toBe(0);
    expect(canonicalEmpty.counts.processing).toBe(0);

    const timelineEmpty = buildCanonicalReplayTimeline('empty-ds', [], []);
    expect(timelineEmpty.entries).toEqual([]);
    expect(timelineEmpty.minMs).toBeNull();
    expect(timelineEmpty.maxMs).toBeNull();
  });

  it('14. canonical replay snapshot conforms to ReplaySnapshot contract', () => {
    const canonical = buildCanonicalReplaySnapshot('test-ds', sampleEvents, sampleCases, 1800);
    expect(canonical.datasetId).toBe('test-ds');
    expect(canonical.asOfMs).toBe(1800);
    expect(canonical.cases.length).toBe(2);

    const case1 = canonical.cases.find((c) => c.caseId === 'CASE-1');
    expect(case1).toBeDefined();
    expect(case1?.state).toBe('processing'); // Review Start is at 1800 -> processing
    expect(case1?.activities).toContain('Intake');

    const case2 = canonical.cases.find((c) => c.caseId === 'CASE-2');
    expect(case2).toBeDefined();
    expect(case2?.state).toBe('unknown'); // CASE-2 opens at 2000 > 1800 -> unknown

    expect(canonical.counts.processing).toBe(1);
    expect(canonical.counts.unknown).toBe(1);
  });

  it('15. canonical replay timeline conforms to ReplayTimeline contract', () => {
    const timeline = buildCanonicalReplayTimeline('test-ds', sampleEvents, sampleCases);
    expect(timeline.datasetId).toBe('test-ds');
    expect(timeline.minMs).toBe(1000);
    expect(timeline.maxMs).toBe(2500);
    expect(timeline.entries.length).toBe(7); // 2 case_opened + 5 lifecycle_events
    expect(timeline.entries[0].kind).toBe('opened');
    expect(timeline.entries[0].caseId).toBe('CASE-1');
  });

  it('16. terminal duration clamping: clamps completed case duration to completion event timestamp', () => {
    const completedCase: CaseInput = {
      caseId: 'CASE-CLAMP-REPLAY',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const completedEvents: Event[] = [
      createEvent('ev-cr-1', 'CASE-CLAMP-REPLAY', 'Review', 'Start', 2000, 'st-cr', 1),
      createEvent('ev-cr-2', 'CASE-CLAMP-REPLAY', 'Review', 'Complete', 3000, 'st-cr', 2),
    ];

    // Cursor at 10000 (7000ms after completion)
    const snapshot = computeReplaySnapshotAtCursor(
      'ds-clamp',
      completedEvents,
      [completedCase],
      10000
    );

    const c = snapshot.cases['CASE-CLAMP-REPLAY'];
    expect(c.state).toBe('completed');
    // Clamped to 3000 - 1000 = 2000ms, NOT 10000 - 1000 = 9000ms
    expect(c.observedElapsedMs).toBe(2000);
    expect(c.observedWaitMs).toBe(1000);
    expect(c.observedActiveDurationMs).toBe(1000);
  });

  it('17. deterministic ordering: cases and timeline entries are stably sorted', () => {
    const unorderedCases: CaseInput[] = [
      {
        caseId: 'CASE-Z',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      },
      {
        caseId: 'CASE-A',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      },
      {
        caseId: 'CASE-M',
        openedAtMs: 1000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Standard',
        channel: 'Portal',
        site: 'US-East',
      },
    ];

    const unorderedEvents: Event[] = [
      createEvent('ev-z', 'CASE-Z', 'Review', 'Start', 2000, 'st-z', 3),
      createEvent('ev-a', 'CASE-A', 'Review', 'Start', 2000, 'st-a', 1),
      createEvent('ev-m', 'CASE-M', 'Review', 'Start', 2000, 'st-m', 2),
    ];

    const snapshot = buildCanonicalReplaySnapshot(
      'ds-order',
      unorderedEvents,
      unorderedCases,
      2500
    );

    expect(snapshot.cases.map((c) => c.caseId)).toEqual(['CASE-A', 'CASE-M', 'CASE-Z']);

    const timeline = buildCanonicalReplayTimeline(
      'ds-order',
      unorderedEvents,
      unorderedCases
    );

    // Opened entries at 1000 sorted by caseId
    expect(timeline.entries.slice(0, 3).map((e) => e.caseId)).toEqual(['CASE-A', 'CASE-M', 'CASE-Z']);
    // Start entries at 2000 sorted by caseId
    expect(timeline.entries.slice(3, 6).map((e) => e.caseId)).toEqual(['CASE-A', 'CASE-M', 'CASE-Z']);
  });

  it('18. terminal evidence: only events on or before cursor are included in evidenceIds', () => {
    const testCase: CaseInput = {
      caseId: 'CASE-EVID',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    };

    const testEvents: Event[] = [
      createEvent('ev-past-1', 'CASE-EVID', 'Review', 'Start', 2000, 'st-1', 1),
      createEvent('ev-past-2', 'CASE-EVID', 'Review', 'Complete', 3000, 'st-1', 2),
      createEvent('ev-future-1', 'CASE-EVID', 'Payment', 'Start', 6000, 'st-2', 3),
      createEvent('ev-future-2', 'CASE-EVID', 'Payment', 'Complete', 7000, 'st-2', 4),
    ];

    const snapshot = buildCanonicalReplaySnapshot('ds-evid', testEvents, [testCase], 4000);
    const c = snapshot.cases[0];

    expect(c.eventIds).toContain('ev-past-1');
    expect(c.eventIds).toContain('ev-past-2');
    expect(c.eventIds).not.toContain('ev-future-1');
    expect(c.eventIds).not.toContain('ev-future-2');
  });
});
