import type { Event, CaseInput } from '../../contracts';
import {
  estimateHistoricalPredictiveRisk,
  type PredictiveRiskAssessment,
  type PredictiveRiskOptions,
} from '../prediction';

export type ReplayPlaybackStatus = 'stopped' | 'playing' | 'paused';

export type ReplaySpeed = 1 | 2 | 5 | 10;

export type CaseHistoricalState = 'queued' | 'active' | 'completed' | 'unknown';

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
 * 2. Case opening occurs before lifecycle events at the same millisecond
 * 3. Stable string tie-breaker using `id`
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

  // Sort strictly by tsMs, type, and id
  items.sort((a, b) => {
    if (a.tsMs !== b.tsMs) {
      return a.tsMs - b.tsMs;
    }
    // Case opening prioritized if same timestamp
    if (a.type !== b.type) {
      return a.type === 'case_opened' ? -1 : 1;
    }
    // Stable ID tie-breaking
    return a.id.localeCompare(b.id);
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

  // Filter events strictly on or before cursor
  const eventsUpToCursor = events.filter(
    (e) => typeof e.tsMs === 'number' && Number.isFinite(e.tsMs) && e.tsMs <= cursorMs
  );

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

  for (const c of cases) {
    const caseEvents = eventsByCase.get(c.caseId) || [];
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
    const observedElapsedMs = Math.max(0, cursorMs - effectiveStartMs);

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
      state = 'completed';
      currentActivity = lastEvent.activity;
    } else if (lastEvent.lifecycle === 'Start') {
      state = 'active';
      currentActivity = lastEvent.activity;
    } else {
      state = 'unknown';
      currentActivity = null;
    }

    if (state === 'active') activeCount++;
    else if (state === 'completed') completedCount++;
    else unknownCount++;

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
    evidenceIds: Array.from(new Set(globalEvidenceIds)),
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
