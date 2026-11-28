import type { Event, CaseInput } from '../../contracts';
import type {
  ReplaySnapshot,
  ReplayTimeline,
  ReplayTimelineEntry,
  ReplayCase,
  ReplayState,
} from '../../contracts/handoff';
import {
  estimateHistoricalPredictiveRisk,
  hasDefensibleTerminalEvidence,
  computeHistoricalRisks,
  compareEvents,
  type PredictiveRiskAssessment,
  type PredictiveRiskOptions,
} from '../prediction';

export type ReplayPlaybackStatus = 'stopped' | 'playing' | 'paused';

export type ReplaySpeed = 1 | 2 | 5 | 10;

export type CaseHistoricalState = 'queued' | 'active' | 'completed' | 'unknown' | 'waiting';

export interface CaseReplayState {
  caseId: string;
  state: CaseHistoricalState;
  openedAtMs: number | null;
  currentActivity: string | null;
  observedElapsedMs: number | null;
  observedWaitMs: number | null;
  observedActiveDurationMs: number | null;
  completedActivities: string[];
  evidenceIds: string[];
  riskAssessment?: PredictiveRiskAssessment;
}

export interface ReplayTimelineItem {
  id: string;
  caseId: string;
  tsMs: number;
  type: 'case_opened' | 'lifecycle_event';
  lifecycle?: 'Start' | 'Complete';
  activity?: string;
  stepInstance?: string;
  sourceRow?: number;
}

export interface ReplayStateSnapshot {
  datasetId: string;
  cursorMs: number;
  minTsMs: number;
  maxTsMs: number;
  totalEventsCount: number;
  processedEventsCount: number;
  activeCasesCount: number;
  queuedCasesCount: number;
  completedCasesCount: number;
  unknownCasesCount: number;
  cases: Record<string, CaseReplayState>;
  evidenceIds: string[];
}

export interface ReplayEngineOptions {
  includeRiskAssessment?: boolean;
  riskOptions?: PredictiveRiskOptions;
}

/**
 * Builds a deterministic, strictly ordered timeline of case opening and lifecycle events.
 * Sorting rules:
 * 1. Timestamp ascending (`tsMs`)
 * 2. Case opening occurs before Start, which occurs before Complete at the same millisecond
 * 3. Case ID ascending
 * 4. Step instance ascending
 * 5. Stable string tie-breaker using `id`
 */
export function buildReplayTimeline(events: Event[], cases: CaseInput[]): ReplayTimelineItem[] {
  const items: ReplayTimelineItem[] = [];

  // Add opening events for cases with a valid opening timestamp
  for (const c of cases) {
    if (typeof c.openedAtMs === 'number' && Number.isFinite(c.openedAtMs)) {
      items.push({
        id: `open-${c.caseId}`,
        caseId: c.caseId,
        tsMs: c.openedAtMs,
        type: 'case_opened',
      });
    }
  }

  // Add valid lifecycle events
  for (const ev of events) {
    if (typeof ev.tsMs === 'number' && Number.isFinite(ev.tsMs)) {
      items.push({
        id: ev.eventId,
        caseId: ev.caseId,
        tsMs: ev.tsMs,
        type: 'lifecycle_event',
        lifecycle: ev.lifecycle,
        activity: ev.activity,
        stepInstance: ev.stepInstance,
        sourceRow: ev.sourceRow,
      });
    }
  }

  // Sort strictly by tsMs, lifecycle rank, caseId, stepInstance, and id
  items.sort((a, b) => {
    if (a.tsMs !== b.tsMs) {
      return a.tsMs - b.tsMs;
    }
    const rank = (item: ReplayTimelineItem) => {
      if (item.type === 'case_opened') return 0;
      if (item.lifecycle === 'Start') return 1;
      return 2;
    };
    const rankDiff = rank(a) - rank(b);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    const caseDiff = (a.caseId || '').localeCompare(b.caseId || '');
    if (caseDiff !== 0) {
      return caseDiff;
    }
    const stepDiff = (a.stepInstance || '').localeCompare(b.stepInstance || '');
    if (stepDiff !== 0) {
      return stepDiff;
    }
    return (a.id || '').localeCompare(b.id || '');
  });

  return items;
}

/**
 * Reconstructs the complete historical digital twin state at an exact cursor timestamp.
 * Strictly ignores all future events and future final status (ts > cursorMs).
 * Seeking backwards is deterministic because this function is completely pure and reproducible.
 */
export function computeReplaySnapshotAtCursor(
  datasetId: string,
  events: Event[],
  cases: CaseInput[],
  cursorMs: number,
  options?: ReplayEngineOptions
): ReplayStateSnapshot {
  const timeline = buildReplayTimeline(events, cases);

  const minTsMs = timeline.length > 0 ? timeline[0].tsMs : cursorMs;
  const maxTsMs = timeline.length > 0 ? timeline[timeline.length - 1].tsMs : cursorMs;

  // Filter events strictly on or before cursor and sort deterministically
  const eventsUpToCursor = events
    .filter((e) => typeof e.tsMs === 'number' && Number.isFinite(e.tsMs) && e.tsMs <= cursorMs)
    .sort(compareEvents);

  const eventsByCase = new Map<string, Event[]>();

  for (const ev of eventsUpToCursor) {
    let arr = eventsByCase.get(ev.caseId);
    if (!arr) {
      arr = [];
      eventsByCase.set(ev.caseId, arr);
    }
    arr.push(ev);
  }

  const caseReplayStates: Record<string, CaseReplayState> = {};
  const globalEvidenceIds: string[] = [];

  let activeCount = 0;
  let queuedCount = 0;
  let completedCount = 0;
  let unknownCount = 0;

  // Process cases in deterministic caseId order
  const sortedCases = [...cases].sort((a, b) => a.caseId.localeCompare(b.caseId));

  for (const c of sortedCases) {
    const rawCaseEvents = eventsByCase.get(c.caseId) || [];
    const caseEvents = [...rawCaseEvents].sort(compareEvents);
    const caseEvidenceIds = caseEvents.map((e) => e.eventId);
    caseEvidenceIds.forEach((eid) => globalEvidenceIds.push(eid));

    const openedAtMs = c.openedAtMs;
    const hasOpening = openedAtMs !== null && openedAtMs !== undefined && openedAtMs <= cursorMs;

    // Case 1: No observable events on or before cursor
    if (caseEvents.length === 0) {
      if (hasOpening) {
        // Opened but no activities started yet
        const waitMs = Math.max(0, cursorMs - openedAtMs);
        caseReplayStates[c.caseId] = {
          caseId: c.caseId,
          state: 'queued',
          openedAtMs,
          currentActivity: null,
          observedElapsedMs: waitMs,
          observedWaitMs: waitMs,
          observedActiveDurationMs: 0,
          completedActivities: [],
          evidenceIds: caseEvidenceIds,
        };
        queuedCount++;
      } else {
        // Case not opened or opened in future
        caseReplayStates[c.caseId] = {
          caseId: c.caseId,
          state: 'unknown',
          openedAtMs: null,
          currentActivity: null,
          observedElapsedMs: null,
          observedWaitMs: null,
          observedActiveDurationMs: null,
          completedActivities: [],
          evidenceIds: [],
        };
        unknownCount++;
      }
      continue;
    }

    // Case 2: Events observed on or before cursor
    const firstEventTs = caseEvents[0].tsMs;
    const effectiveStartMs = hasOpening ? Math.min(openedAtMs, firstEventTs) : firstEventTs;

    // Track active activity instances and completions
    const activeInstances: Record<string, { activity: string; startMs: number }> = {};
    const completedActivities: string[] = [];
    let totalActiveMs = 0;

    for (const ev of caseEvents) {
      if (ev.lifecycle === 'Start') {
        activeInstances[ev.stepInstance] = { activity: ev.activity, startMs: ev.tsMs };
      } else if (ev.lifecycle === 'Complete') {
        const instance = activeInstances[ev.stepInstance];
        if (instance !== undefined && ev.tsMs >= instance.startMs) {
          totalActiveMs += (ev.tsMs - instance.startMs);
          delete activeInstances[ev.stepInstance];
        }
        completedActivities.push(ev.activity);
      }
    }

    // Add ongoing durations for active instances open at cursor
    const openEntries = Object.entries(activeInstances);
    for (const [, inst] of openEntries) {
      if (cursorMs >= inst.startMs) {
        totalActiveMs += (cursorMs - inst.startMs);
      }
    }

    const lastEvent = caseEvents[caseEvents.length - 1];
    let state: CaseHistoricalState = 'unknown';
    let currentActivity: string | null = null;

    if (openEntries.length > 0) {
      state = 'active';
      // Take the most recently started active instance
      const sortedOpen = openEntries.sort((a, b) => b[1].startMs - a[1].startMs);
      currentActivity = sortedOpen[0][1].activity;
    } else if (lastEvent.lifecycle === 'Complete') {
      const isTerminal = hasDefensibleTerminalEvidence(
        completedActivities,
        lastEvent.activity,
        options?.riskOptions
      );
      if (isTerminal) {
        state = 'completed';
        currentActivity = lastEvent.activity;
      } else {
        // A case waiting between completed steps is waiting, not completed.
        state = 'waiting';
        currentActivity = lastEvent.activity;
      }
    } else if (lastEvent.lifecycle === 'Start') {
      state = 'active';
      currentActivity = lastEvent.activity;
    } else {
      state = 'unknown';
      currentActivity = null;
    }

    if (state === 'active') activeCount++;
    else if (state === 'completed') completedCount++;
    else if (state === 'waiting') queuedCount++;
    else unknownCount++;

    // C08: Terminal duration clamping
    // Completed cases clamp observed elapsed time to completion event timestamp
    const endTsMs =
      state === 'completed' && lastEvent.lifecycle === 'Complete'
        ? Math.min(lastEvent.tsMs, cursorMs)
        : cursorMs;

    const observedElapsedMs = Math.max(0, endTsMs - effectiveStartMs);
    const observedWaitMs = Math.max(0, observedElapsedMs - totalActiveMs);

    const caseStateObj: CaseReplayState = {
      caseId: c.caseId,
      state,
      openedAtMs: hasOpening ? openedAtMs : null,
      currentActivity,
      observedElapsedMs,
      observedWaitMs,
      observedActiveDurationMs: totalActiveMs,
      completedActivities,
      evidenceIds: caseEvidenceIds,
    };

    // Integrate historical risk assessment if enabled
    if (options?.includeRiskAssessment && state !== 'unknown') {
      try {
        caseStateObj.riskAssessment = estimateHistoricalPredictiveRisk(
          c.caseId,
          cursorMs,
          events,
          cases,
          options.riskOptions
        );
      } catch {
        // Safe degrade if prediction cannot be evaluated
      }
    }

    caseReplayStates[c.caseId] = caseStateObj;
  }

  // Count items processed on or before cursor
  const processedEventsCount = timeline.filter((i) => i.tsMs <= cursorMs).length;

  return {
    datasetId,
    cursorMs,
    minTsMs,
    maxTsMs,
    totalEventsCount: timeline.length,
    processedEventsCount,
    activeCasesCount: activeCount,
    queuedCasesCount: queuedCount,
    completedCasesCount: completedCount,
    unknownCasesCount: unknownCount,
    cases: caseReplayStates,
    evidenceIds: Array.from(new Set(globalEvidenceIds)).sort(),
  };
}

/**
 * Pure Replay Controller class providing playback control (play, pause, seek, reset, speed).
 * Manages interval timers and guarantees full cleanup on unmount or reset.
 */
export class ReplayController {
  private datasetId: string;
  private events: Event[];
  private cases: CaseInput[];
  private cursorMs: number;
  private minTsMs: number;
  private maxTsMs: number;
  private playbackStatus: ReplayPlaybackStatus = 'stopped';
  private speed: ReplaySpeed = 1;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private onStateChange?: (state: ReplayStateSnapshot) => void;
  private options?: ReplayEngineOptions;

  constructor(
    datasetId: string,
    events: Event[],
    cases: CaseInput[],
    options?: ReplayEngineOptions,
    onStateChange?: (state: ReplayStateSnapshot) => void
  ) {
    this.datasetId = datasetId;
    this.events = [...events];
    this.cases = [...cases];
    this.options = options;
    this.onStateChange = onStateChange;

    const timeline = buildReplayTimeline(events, cases);
    this.minTsMs = timeline.length > 0 ? timeline[0].tsMs : 0;
    this.maxTsMs = timeline.length > 0 ? timeline[timeline.length - 1].tsMs : 0;
    this.cursorMs = this.minTsMs;
  }

  public getSnapshot(): ReplayStateSnapshot {
    return computeReplaySnapshotAtCursor(
      this.datasetId,
      this.events,
      this.cases,
      this.cursorMs,
      this.options
    );
  }

  public getPlaybackStatus(): ReplayPlaybackStatus {
    return this.playbackStatus;
  }

  public getSpeed(): ReplaySpeed {
    return this.speed;
  }

  public setSpeed(speed: ReplaySpeed): void {
    this.speed = speed;
    if (this.playbackStatus === 'playing') {
      this.pause();
      this.play();
    }
  }

  public play(stepIntervalMs = 100, stepSimulatedMs?: number): void {
    if (this.playbackStatus === 'playing') return;

    this.playbackStatus = 'playing';
    const incrementMs = stepSimulatedMs ?? (1000 * this.speed);

    this.timerId = setInterval(() => {
      if (this.cursorMs >= this.maxTsMs) {
        this.pause();
        return;
      }
      this.seek(Math.min(this.maxTsMs, this.cursorMs + incrementMs));
    }, stepIntervalMs);
  }

  public pause(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.playbackStatus = 'paused';
  }

  public seek(targetTsMs: number): ReplayStateSnapshot {
    this.cursorMs = Math.max(this.minTsMs, Math.min(this.maxTsMs, targetTsMs));
    const snapshot = this.getSnapshot();
    if (this.onStateChange) {
      this.onStateChange(snapshot);
    }
    return snapshot;
  }

  public reset(): ReplayStateSnapshot {
    this.pause();
    this.playbackStatus = 'stopped';
    this.cursorMs = this.minTsMs;
    const snapshot = this.getSnapshot();
    if (this.onStateChange) {
      this.onStateChange(snapshot);
    }
    return snapshot;
  }

  /**
   * Resets replay state when switching to a different dataset.
   */
  public switchDataset(newDatasetId: string, newEvents: Event[], newCases: CaseInput[]): ReplayStateSnapshot {
    this.destroy();
    this.datasetId = newDatasetId;
    this.events = [...newEvents];
    this.cases = [...newCases];

    const timeline = buildReplayTimeline(this.events, this.cases);
    this.minTsMs = timeline.length > 0 ? timeline[0].tsMs : 0;
    this.maxTsMs = timeline.length > 0 ? timeline[timeline.length - 1].tsMs : 0;
    this.cursorMs = this.minTsMs;
    this.playbackStatus = 'stopped';

    const snapshot = this.getSnapshot();
    if (this.onStateChange) {
      this.onStateChange(snapshot);
    }
    return snapshot;
  }

  /**
   * Clean up timers on component unmount or teardown.
   */
  public destroy(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.playbackStatus = 'stopped';
  }
}

/**
 * Maps internal CaseHistoricalState to canonical ReplayState contract.
 */
export function toCanonicalReplayState(state: CaseHistoricalState): ReplayState {
  switch (state) {
    case 'active':
      return 'processing';
    case 'queued':
    case 'waiting':
      return 'waiting';
    case 'completed':
      return 'completed';
    default:
      return 'unknown';
  }
}

/**
 * Builds canonical ReplaySnapshot matching the frozen contract.
 */
export function buildCanonicalReplaySnapshot(
  datasetId: string,
  allEvents: Event[],
  allCases: CaseInput[],
  cursorMs: number,
  options?: ReplayEngineOptions
): ReplaySnapshot {
  const snapshot = computeReplaySnapshotAtCursor(datasetId, allEvents, allCases, cursorMs, options);

  const cases: ReplayCase[] = Object.values(snapshot.cases)
    .sort((a, b) => a.caseId.localeCompare(b.caseId))
    .map((c) => {
      const elapsedMin =
        typeof c.observedElapsedMs === 'number'
          ? c.observedElapsedMs / 60000
          : null;

      return {
        caseId: c.caseId,
        state: toCanonicalReplayState(c.state),
        activities: [...c.completedActivities],
        elapsedMin,
        eventIds: [...c.evidenceIds].sort(),
        limitations: [
          'Historical reconstructed state as of specified replay cursor timestamp.',
          'Durations reflect observed elapsed times without projecting future completion.',
        ],
      };
    });

  const counts: Record<ReplayState, number> = {
    waiting: 0,
    processing: 0,
    completed: 0,
    unknown: 0,
  };

  for (const c of cases) {
    counts[c.state] = (counts[c.state] || 0) + 1;
  }

  const risks = computeHistoricalRisks(
    datasetId,
    cursorMs,
    allEvents,
    allCases,
    options?.riskOptions
  ).risks;

  return {
    datasetId,
    asOfMs: cursorMs,
    counts,
    cases,
    risks,
  };
}

/**
 * Builds canonical ReplayTimeline matching the frozen contract.
 */
export function buildCanonicalReplayTimeline(
  datasetIdOrEvents: string | Event[],
  allEventsOrCases: Event[] | CaseInput[],
  maybeCases?: CaseInput[]
): ReplayTimeline {
  const datasetId = typeof datasetIdOrEvents === 'string' ? datasetIdOrEvents : '';
  const allEvents = Array.isArray(datasetIdOrEvents) ? datasetIdOrEvents : (allEventsOrCases as Event[]);
  const allCases = Array.isArray(datasetIdOrEvents) ? (allEventsOrCases as CaseInput[]) : (maybeCases ?? []);
  const items = buildReplayTimeline(allEvents, allCases);

  const entries: ReplayTimelineEntry[] = items.map((item) => ({
    tsMs: item.tsMs,
    kind: item.type === 'case_opened' ? 'opened' : (item.lifecycle ?? 'Start'),
    caseId: item.caseId,
    eventId: item.type === 'case_opened' ? null : item.id,
    stepInstance: item.stepInstance ?? null,
  }));

  entries.sort((a, b) => {
    if (a.tsMs !== b.tsMs) return a.tsMs - b.tsMs;
    const rank = (k: string) => (k === 'opened' ? 0 : k === 'Start' ? 1 : 2);
    const rDiff = rank(a.kind) - rank(b.kind);
    if (rDiff !== 0) return rDiff;
    const cDiff = (a.caseId || '').localeCompare(b.caseId || '');
    if (cDiff !== 0) return cDiff;
    const sDiff = (a.stepInstance || '').localeCompare(b.stepInstance || '');
    if (sDiff !== 0) return sDiff;
    return (a.eventId || '').localeCompare(b.eventId || '');
  });

  return {
    datasetId,
    minMs: entries.length > 0 ? entries[0].tsMs : null,
    maxMs: entries.length > 0 ? entries[entries.length - 1].tsMs : null,
    entries,
  };
}
