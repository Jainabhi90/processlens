import type {
  Event,
  CaseInput,
  SOPStep,
  ReplayState,
  ReplayCase,
  ReplaySnapshot,
  ReplayTimelineEntry,
  ReplayTimeline,
  Risk,
} from '../../contracts';
import {
  estimateHistoricalPredictiveRisk,
  getTerminalActivities,
  type PredictiveRiskAssessment,
  type PredictiveRiskOptions,
} from '../prediction';

export type ReplayPlaybackStatus = 'stopped' | 'playing' | 'paused';

export type ReplaySpeed = 1 | 2 | 5 | 10;

export type CaseHistoricalState = 'queued' | 'waiting' | 'active' | 'processing' | 'completed' | 'unknown';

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
  kind: 'opened' | 'Start' | 'Complete';
  lifecycle?: 'Start' | 'Complete';
  activity?: string;
  stepInstance: string | null;
  eventId: string | null;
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
  counts: Record<ReplayState, number>;
  cases: Record<string, CaseReplayState>;
  evidenceIds: string[];
}

export interface ReplayEngineOptions {
  includeRiskAssessment?: boolean;
  riskOptions?: PredictiveRiskOptions;
  sop?: readonly SOPStep[] | SOPStep[];
  terminalActivities?: Set<string> | string[];
}

/**
 * Builds a deterministic, strictly ordered timeline of case opening and lifecycle events.
 * Sorting rules (Master PRD REP-01):
 * 1. Timestamp ascending (`tsMs`)
 * 2. Case opening precedes lifecycle events at the same millisecond (`opened` < `Start` < `Complete`)
 * 3. Start precedes Complete for same-instance zero-duration events
 * 4. Stable tie-breaker using caseId and id
 */
export function buildReplayTimeline(
  events: readonly Event[] | Event[],
  cases: readonly CaseInput[] | CaseInput[]
): ReplayTimelineItem[] {
  const items: ReplayTimelineItem[] = [];

  // Add opening events for cases with a valid opening timestamp
  for (const c of cases) {
    if (typeof c.openedAtMs === 'number' && Number.isFinite(c.openedAtMs)) {
      items.push({
        id: `open-${c.caseId}`,
        caseId: c.caseId,
        tsMs: c.openedAtMs,
        type: 'case_opened',
        kind: 'opened',
        stepInstance: null,
        eventId: null,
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
        kind: ev.lifecycle,
        lifecycle: ev.lifecycle,
        activity: ev.activity,
        stepInstance: ev.stepInstance ?? null,
        eventId: ev.eventId,
        sourceRow: ev.sourceRow,
      });
    }
  }

  // Sort strictly by tsMs, kind, and id
  items.sort((a, b) => {
    if (a.tsMs !== b.tsMs) {
      return a.tsMs - b.tsMs;
    }
    // Case opening prioritized if same timestamp, then Start before Complete
    const kindScore = (kind: string) => (kind === 'opened' ? 0 : kind === 'Start' ? 1 : 2);
    const scoreDiff = kindScore(a.kind) - kindScore(b.kind);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    // Stable ID tie-breaking
    if (a.caseId !== b.caseId) {
      return a.caseId.localeCompare(b.caseId);
    }
    return a.id.localeCompare(b.id);
  });

  return items;
}

/**
 * Compute canonical ReplayTimeline for GET /api/v1/datasets/:id/replay (without cursor).
 */
export function computeReplayTimeline(
  datasetId: string,
  events: readonly Event[] | Event[],
  cases: readonly CaseInput[] | CaseInput[]
): ReplayTimeline {
  const items = buildReplayTimeline(events, cases);
  const entries: ReplayTimelineEntry[] = items.map((i) => ({
    tsMs: i.tsMs,
    kind: i.kind,
    caseId: i.caseId,
    eventId: i.eventId,
    stepInstance: i.stepInstance,
  }));
  const minMs = entries.length > 0 ? entries[0].tsMs : null;
  const maxMs = entries.length > 0 ? entries[entries.length - 1].tsMs : null;
  return { datasetId, minMs, maxMs, entries };
}

/**
 * Reconstructs the complete historical digital twin state at an exact cursor timestamp.
 * Strictly ignores all future events and future final status (ts > cursorMs).
 * Seeking backwards is deterministic because this function is completely pure and reproducible.
 */
export function computeReplaySnapshotAtCursor(
  datasetId: string,
  events: readonly Event[] | Event[],
  cases: readonly CaseInput[] | CaseInput[],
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

  const terminalActs = options?.terminalActivities instanceof Set
    ? options.terminalActivities
    : new Set(options?.terminalActivities ?? []);
  if (terminalActs.size === 0 && options?.sop) {
    const sopTerminals = getTerminalActivities(options.sop);
    sopTerminals.forEach((a) => terminalActs.add(a));
  }

  for (const c of cases) {
    const caseEvents = (eventsByCase.get(c.caseId) || []).sort((a, b) => {
      if (a.tsMs !== b.tsMs) return a.tsMs - b.tsMs;
      if (a.lifecycle !== b.lifecycle) return a.lifecycle === 'Start' ? -1 : 1;
      return (a.sourceRow ?? 0) - (b.sourceRow ?? 0) || a.eventId.localeCompare(b.eventId);
    });

    const caseEvidenceIds = caseEvents.map((e) => e.eventId);
    caseEvidenceIds.forEach((eid) => globalEvidenceIds.push(eid));

    const openedAtMs = c.openedAtMs;
    const hasOpening = openedAtMs !== null && openedAtMs !== undefined && Number.isFinite(openedAtMs) && openedAtMs <= cursorMs;

    // Case 1: No observable events on or before cursor
    if (caseEvents.length === 0) {
      if (hasOpening) {
        // Opened but no activities started yet -> queued / waiting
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
    // If case opening timestamp is in the future relative to cursor, evidence is contradictory
    if (openedAtMs !== null && Number.isFinite(openedAtMs) && openedAtMs > cursorMs) {
      caseReplayStates[c.caseId] = {
        caseId: c.caseId,
        state: 'unknown',
        openedAtMs: null,
        currentActivity: null,
        observedElapsedMs: null,
        observedWaitMs: null,
        observedActiveDurationMs: null,
        completedActivities: [],
        evidenceIds: caseEvidenceIds,
      };
      unknownCount++;
      continue;
    }

    const firstEventTs = caseEvents[0].tsMs;
    const effectiveStartMs = hasOpening ? Math.min(openedAtMs, firstEventTs) : firstEventTs;
    const observedElapsedMs = Math.max(0, cursorMs - effectiveStartMs);

    // Track active activity instances and completions
    const activeInstances: Record<string, { activity: string; startMs: number }> = {};
    const completedActivities: string[] = [];
    let totalActiveMs = 0;
    let lastCompletedActivity: string | null = null;

    for (const ev of caseEvents) {
      if (ev.lifecycle === 'Start') {
        activeInstances[ev.stepInstance] = { activity: ev.activity, startMs: ev.tsMs };
      } else if (ev.lifecycle === 'Complete') {
        const instance = activeInstances[ev.stepInstance];
        if (instance !== undefined && ev.tsMs >= instance.startMs) {
          totalActiveMs += (ev.tsMs - instance.startMs);
          delete activeInstances[ev.stepInstance];
          lastCompletedActivity = ev.activity;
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

    let state: CaseHistoricalState = 'unknown';
    let currentActivity: string | null = null;

    if (openEntries.length > 0) {
      state = 'active';
      // Take the most recently started active instance
      const sortedOpen = openEntries.sort((a, b) => b[1].startMs - a[1].startMs);
      currentActivity = sortedOpen[0][1].activity;
    } else {
      // All started instances completed on or before cursorMs!
      // Check for between-step waiting:
      const hasFutureEvents = events.some(
        (e) => e.caseId === c.caseId && typeof e.tsMs === 'number' && e.tsMs > cursorMs
      );

      if (hasFutureEvents) {
        // Step finished, but more steps occur in the future:
        // Case is WAITING between activities! NOT completed!
        state = 'waiting';
        currentActivity = null;
      } else {
        const isTerminal = lastCompletedActivity !== null && terminalActs.has(lastCompletedActivity);

        if (terminalActs.size > 0) {
          if (isTerminal) {
            state = 'completed';
            currentActivity = lastCompletedActivity;
          } else {
            // Intermediate activity finished in known SOP, terminal step not reached
            state = 'waiting';
            currentActivity = null;
          }
        } else {
          // No terminal activities or SOP defined: if no future events, last observed completion is terminal
          state = 'completed';
          currentActivity = lastCompletedActivity;
        }
      }
    }

    if (state === 'active') activeCount++;
    else if (state === 'waiting') queuedCount++;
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
    if (options?.includeRiskAssessment && state !== 'completed') {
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

  const counts: Record<ReplayState, number> = {
    waiting: queuedCount,
    processing: activeCount,
    completed: completedCount,
    unknown: unknownCount,
  };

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
    counts,
    cases: caseReplayStates,
    evidenceIds: Array.from(new Set(globalEvidenceIds)),
  };
}

/**
 * Compute canonical ReplaySnapshot conforming to `src/contracts/handoff.ts`
 * for GET /api/v1/datasets/:id/replay?cursor=<ms>
 */
export function computeCanonicalReplaySnapshot(
  datasetId: string,
  events: readonly Event[] | Event[],
  cases: readonly CaseInput[] | CaseInput[],
  cursorMs: number,
  sop?: readonly SOPStep[] | SOPStep[],
  options?: ReplayEngineOptions
): ReplaySnapshot {
  const internalSnap = computeReplaySnapshotAtCursor(
    datasetId,
    events,
    cases,
    cursorMs,
    { ...options, sop }
  );

  const replayCases: ReplayCase[] = [];
  const risks: Risk[] = [];

  for (const c of cases) {
    const caseState = internalSnap.cases[c.caseId];
    if (!caseState) continue;

    const canonicalState: ReplayState =
      caseState.state === 'active' || caseState.state === 'processing'
        ? 'processing'
        : caseState.state === 'queued' || caseState.state === 'waiting'
        ? 'waiting'
        : caseState.state === 'completed'
        ? 'completed'
        : 'unknown';

    const elapsedMin = caseState.observedElapsedMs !== null
      ? caseState.observedElapsedMs / 60000
      : null;

    replayCases.push({
      caseId: c.caseId,
      state: canonicalState,
      activities: caseState.completedActivities,
      elapsedMin,
      eventIds: caseState.evidenceIds,
      limitations: [
        'Historical digital twin state reconstructed strictly on or before cursor cutoff.',
      ],
    });

    // Evaluate risk for in-flight (waiting or processing) cases
    if (canonicalState === 'waiting' || canonicalState === 'processing') {
      try {
        const assessment = estimateHistoricalPredictiveRisk(
          c.caseId,
          cursorMs,
          events,
          cases,
          { sop }
        );

        const canonicalLevel: 'normal' | 'watch' | 'high' | 'unknown' =
          assessment.riskLevel === 'insufficient_evidence'
            ? 'unknown'
            : assessment.riskLevel === 'high' || assessment.riskLevel === 'critical'
            ? 'high'
            : assessment.riskLevel === 'moderate'
            ? 'watch'
            : 'normal';

        const p75 = assessment.thresholds.medianWaitMs !== null
          ? assessment.thresholds.medianWaitMs / 60000
          : null;
        const p90 = assessment.thresholds.p90WaitMs !== null
          ? assessment.thresholds.p90WaitMs / 60000
          : null;

        const historicalCaseIds = Array.from(
          new Set(
            assessment.evidenceIds
              .map((id) => {
                const ev = events.find((e) => e.eventId === id);
                return ev ? ev.caseId : null;
              })
              .filter((id): id is string => id !== null && id !== c.caseId)
          )
        );

        risks.push({
          caseId: c.caseId,
          asOfMs: cursorMs,
          state: canonicalState,
          activity: caseState.currentActivity,
          level: canonicalLevel,
          elapsedMin,
          p75,
          p90,
          sampleSize: assessment.cohort.sampleSize,
          cohort: assessment.cohort.matchingStrategy !== 'none'
            ? `${assessment.cohort.matchingCriteria.activity ?? 'any'} (${assessment.cohort.matchingStrategy})`
            : 'none',
          historicalCaseIds,
          eventIds: assessment.evidenceIds,
          limitations: assessment.limitations,
        });
      } catch {
        // Safe degrade if risk calculation cannot complete
      }
    }
  }

  replayCases.sort((a, b) => a.caseId.localeCompare(b.caseId));
  risks.sort((a, b) => a.caseId.localeCompare(b.caseId));

  return {
    datasetId,
    asOfMs: cursorMs,
    counts: internalSnap.counts,
    cases: replayCases,
    risks,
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
