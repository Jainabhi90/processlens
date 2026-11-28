import type {
  Event,
  CaseInput,
  SOPStep,
  NormalizedDataset,
  Finding,
  DeepReadonly,
  Risk,
  RiskResponse,
} from '../../contracts';
import { calculatePercentile } from '../analytics';

export type HistoricalCaseState = 'queued' | 'waiting' | 'processing' | 'completed' | 'unknown';

export type PredictiveRiskLevel = 'low' | 'moderate' | 'high' | 'critical' | 'insufficient_evidence';

export type ControlComplianceRisk = 'none' | 'pending_control' | 'confirmed_violation' | 'unknown';

export interface PredictiveRiskAssessment {
  caseId: string;
  asOfMs: number;
  caseState: HistoricalCaseState;
  currentActivity: string | null;
  observedElapsedMs: number | null;
  observedWaitMs: number | null;
  observedActiveDurationMs: number | null;
  riskLevel: PredictiveRiskLevel;
  basis: string;
  cohort: {
    matchingStrategy: 'exact' | 'activity_fallback' | 'none';
    sampleSize: number;
    matchingCriteria: {
      activity: string | null;
      priority: string | null;
      complexity: string | null;
    };
  };
  thresholds: {
    medianWaitMs: number | null;
    p90WaitMs: number | null;
    medianElapsedMs: number | null;
    p90ElapsedMs: number | null;
  };
  controlRisk: {
    status: ControlComplianceRisk;
    missingMandatoryActivities: string[];
    details: string;
  };
  evidenceIds: string[];
  limitations: string[];
}

export interface PredictiveRiskOptions {
  minCohortSize?: number;
  p90RiskMultiplier?: number;
  mandatoryActivities?: string[];
  terminalActivities?: Set<string> | string[];
  sop?: readonly SOPStep[] | SOPStep[];
}

const DEFAULT_MIN_COHORT_SIZE = 5;
const DEFAULT_LIMITATIONS = [
  'Historical statistical correlation only; does not claim causality, fault, or individual actor responsibility.',
  'Predictions are conditioned strictly on information available up to the given asOfMs cutoff timestamp.',
  'Empirical waiting-time and elapsed duration distributions may reflect seasonal or batching variations.',
  'Historical training cohort includes only demonstrably completed cases finished strictly before cutoff.',
];

/**
 * Extract terminal activities for routes from SOP definitions.
 */
export function getTerminalActivities(
  sop?: readonly SOPStep[] | SOPStep[]
): Set<string> {
  const terminal = new Set<string>();
  if (sop && sop.length > 0) {
    const routes = new Map<string, { maxSeq: number; activity: string }>();
    for (const step of sop) {
      const existing = routes.get(step.route);
      if (!existing || step.sequence > existing.maxSeq) {
        routes.set(step.route, { maxSeq: step.sequence, activity: step.activity });
      }
    }
    for (const { activity } of routes.values()) {
      terminal.add(activity);
    }
  }
  return terminal;
}

/**
 * Filter events strictly up to asOfMs to prevent future-event leakage.
 * Deterministic sort: tsMs ascending, Start before Complete for same tsMs, sourceRow, eventId.
 */
export function filterEventsUpToAsOf(events: readonly Event[] | Event[], asOfMs: number): Event[] {
  return events
    .filter((e) => typeof e.tsMs === 'number' && Number.isFinite(e.tsMs) && e.tsMs <= asOfMs)
    .sort((a, b) => {
      if (a.tsMs !== b.tsMs) return a.tsMs - b.tsMs;
      if (a.lifecycle !== b.lifecycle) {
        return a.lifecycle === 'Start' ? -1 : 1;
      }
      if (a.sourceRow !== b.sourceRow) return (a.sourceRow ?? 0) - (b.sourceRow ?? 0);
      return a.eventId.localeCompare(b.eventId);
    });
}

/**
 * Determine the historical case state at asOfMs based only on events and opening time <= asOfMs.
 * Preserves between-step waiting: a case waiting between activities is NOT completed.
 */
export function determineHistoricalCaseState(
  caseMeta: CaseInput | undefined,
  eventsUpToAsOf: Event[],
  asOfMs: number,
  options?: {
    sop?: readonly SOPStep[] | SOPStep[];
    terminalActivities?: Set<string> | string[];
    allEvents?: readonly Event[] | Event[];
  }
): {
  state: HistoricalCaseState;
  currentActivity: string | null;
  observedElapsedMs: number | null;
  observedWaitMs: number | null;
  observedActiveDurationMs: number | null;
  evidenceIds: string[];
} {
  const caseId = caseMeta?.caseId;
  const caseEvents = eventsUpToAsOf
    .filter((e) => !caseId || e.caseId === caseId)
    .sort((a, b) => {
      if (a.tsMs !== b.tsMs) return a.tsMs - b.tsMs;
      if (a.lifecycle !== b.lifecycle) {
        return a.lifecycle === 'Start' ? -1 : 1;
      }
      return (a.sourceRow ?? 0) - (b.sourceRow ?? 0) || a.eventId.localeCompare(b.eventId);
    });

  const evidenceIds = caseEvents.map((e) => e.eventId);
  const openedAtMs = caseMeta?.openedAtMs ?? null;
  const hasOpening = openedAtMs !== null && Number.isFinite(openedAtMs) && openedAtMs <= asOfMs;

  if (caseEvents.length === 0) {
    if (hasOpening) {
      const waitMs = Math.max(0, asOfMs - openedAtMs!);
      return {
        state: 'queued',
        currentActivity: null,
        observedElapsedMs: waitMs,
        observedWaitMs: waitMs,
        observedActiveDurationMs: 0,
        evidenceIds,
      };
    }
    return {
      state: 'unknown',
      currentActivity: null,
      observedElapsedMs: null,
      observedWaitMs: null,
      observedActiveDurationMs: null,
      evidenceIds: [],
    };
  }

  // If opening time is after asOfMs, events <= asOfMs are contradictory
  if (openedAtMs !== null && Number.isFinite(openedAtMs) && openedAtMs > asOfMs) {
    return {
      state: 'unknown',
      currentActivity: null,
      observedElapsedMs: null,
      observedWaitMs: null,
      observedActiveDurationMs: null,
      evidenceIds,
    };
  }

  const firstEventTs = caseEvents[0].tsMs;
  const effectiveStartMs = hasOpening ? Math.min(openedAtMs!, firstEventTs) : firstEventTs;
  const observedElapsedMs = Math.max(0, asOfMs - effectiveStartMs);

  const activityStarts: Record<string, { activity: string; startMs: number }> = {};
  let totalActiveMs = 0;
  let lastCompletedActivity: string | null = null;

  for (const ev of caseEvents) {
    if (ev.lifecycle === 'Start') {
      activityStarts[ev.stepInstance] = { activity: ev.activity, startMs: ev.tsMs };
    } else if (ev.lifecycle === 'Complete') {
      const start = activityStarts[ev.stepInstance];
      if (start !== undefined && ev.tsMs >= start.startMs) {
        totalActiveMs += (ev.tsMs - start.startMs);
        delete activityStarts[ev.stepInstance];
        lastCompletedActivity = ev.activity;
      }
    }
  }

  const openInstances = Object.entries(activityStarts);
  for (const [, inst] of openInstances) {
    if (asOfMs >= inst.startMs) {
      totalActiveMs += (asOfMs - inst.startMs);
    }
  }

  let state: HistoricalCaseState = 'processing';
  let currentActivity: string | null = null;

  if (openInstances.length > 0) {
    state = 'processing';
    const sortedOpen = openInstances.sort((a, b) => b[1].startMs - a[1].startMs);
    currentActivity = sortedOpen[0][1].activity;
  } else {
    // All started instances up to asOfMs have completed!
    const cid = caseId ?? caseEvents[0].caseId;
    const hasFutureEvents = options?.allEvents?.some(
      (e) => e.caseId === cid && typeof e.tsMs === 'number' && e.tsMs > asOfMs
    ) ?? false;

    if (hasFutureEvents) {
      // Step completed, but more steps exist later:
      // Case is WAITING between activities! NOT completed!
      state = 'waiting';
      currentActivity = null;
    } else {
      const terminalActs = options?.terminalActivities instanceof Set
        ? options.terminalActivities
        : new Set(options?.terminalActivities ?? []);
      if (terminalActs.size === 0 && options?.sop) {
        const sopTerminals = getTerminalActivities(options.sop);
        sopTerminals.forEach((a) => terminalActs.add(a));
      }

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

  const observedWaitMs = Math.max(0, observedElapsedMs - totalActiveMs);

  return {
    state,
    currentActivity,
    observedElapsedMs,
    observedWaitMs,
    observedActiveDurationMs: totalActiveMs,
    evidenceIds,
  };
}

/**
 * Historical completed case summary up to asOfMs
 */
export interface HistoricalCompletedCase {
  caseId: string;
  activity: string;
  priority: string;
  complexity: string;
  elapsedMs: number;
  waitMs: number;
  evidenceIds: string[];
}

/**
 * Extract demonstrably completed historical cases strictly finished before or at asOfMs.
 * Excludes in-progress cases, cases with events after asOfMs, and incomplete routes.
 */
export function extractHistoricalCompletedCases(
  allEvents: readonly Event[] | Event[],
  allCases: readonly CaseInput[] | CaseInput[],
  asOfMs: number,
  options?: {
    terminalActivities?: Set<string> | string[];
    sop?: readonly SOPStep[] | SOPStep[];
    targetCaseId?: string;
  }
): HistoricalCompletedCase[] {
  const casesMap = new Map(allCases.map((c) => [c.caseId, c]));
  const eventsByCase = new Map<string, Event[]>();

  for (const ev of allEvents) {
    if (typeof ev.tsMs !== 'number' || !Number.isFinite(ev.tsMs)) continue;
    let arr = eventsByCase.get(ev.caseId);
    if (!arr) {
      arr = [];
      eventsByCase.set(ev.caseId, arr);
    }
    arr.push(ev);
  }

  const terminalActs = options?.terminalActivities instanceof Set
    ? options.terminalActivities
    : new Set(options?.terminalActivities ?? []);
  if (terminalActs.size === 0 && options?.sop) {
    const sopTerminals = getTerminalActivities(options.sop);
    sopTerminals.forEach((a) => terminalActs.add(a));
  }

  const completedList: HistoricalCompletedCase[] = [];

  for (const [caseId, events] of eventsByCase.entries()) {
    if (options?.targetCaseId && caseId === options.targetCaseId) continue;
    if (events.length === 0) continue;

    // RULE 1: Cutoff correctness - all events of a completed training case must occur on or before asOfMs!
    const hasEventsAfterCutoff = events.some((e) => e.tsMs > asOfMs);
    if (hasEventsAfterCutoff) continue;

    const caseInput = casesMap.get(caseId);
    // RULE 2: Case status check: In progress cases in the workbook are not completed
    if (caseInput?.status === 'In progress' || caseInput?.status === 'Unknown') continue;

    // Filter and sort events
    const eventsUpToCutoff = events
      .filter((e) => e.tsMs <= asOfMs)
      .sort((a, b) => {
        if (a.tsMs !== b.tsMs) return a.tsMs - b.tsMs;
        if (a.lifecycle !== b.lifecycle) return a.lifecycle === 'Start' ? -1 : 1;
        return (a.sourceRow ?? 0) - (b.sourceRow ?? 0) || a.eventId.localeCompare(b.eventId);
      });

    if (eventsUpToCutoff.length === 0) continue;

    const openedAtMs = caseInput?.openedAtMs ?? null;
    const activityStarts: Record<string, number> = {};
    let totalActiveMs = 0;
    let lastCompletedActivity: string | null = null;

    for (const ev of eventsUpToCutoff) {
      if (ev.lifecycle === 'Start') {
        activityStarts[ev.stepInstance] = ev.tsMs;
      } else if (ev.lifecycle === 'Complete') {
        const start = activityStarts[ev.stepInstance];
        if (start !== undefined && ev.tsMs >= start) {
          totalActiveMs += (ev.tsMs - start);
          delete activityStarts[ev.stepInstance];
          lastCompletedActivity = ev.activity;
        }
      }
    }

    const hasUnclosedStarts = Object.keys(activityStarts).length > 0;
    const lastEv = eventsUpToCutoff[eventsUpToCutoff.length - 1];

    if (hasUnclosedStarts || lastEv.lifecycle !== 'Complete') continue;

    // Terminal activity check if known
    if (terminalActs.size > 0 && lastCompletedActivity !== null && !terminalActs.has(lastCompletedActivity)) {
      continue;
    }

    const firstEventTs = eventsUpToCutoff[0].tsMs;
    const startMs = (openedAtMs !== null && Number.isFinite(openedAtMs) && openedAtMs <= firstEventTs)
      ? openedAtMs
      : firstEventTs;
    const endMs = lastEv.tsMs;
    const elapsedMs = Math.max(0, endMs - startMs);
    const waitMs = Math.max(0, elapsedMs - totalActiveMs);

    completedList.push({
      caseId,
      activity: lastCompletedActivity ?? lastEv.activity,
      priority: caseInput?.priority ?? 'unknown',
      complexity: caseInput?.complexity ?? 'unknown',
      elapsedMs,
      waitMs,
      evidenceIds: eventsUpToCutoff.map((e) => e.eventId),
    });
  }

  return completedList;
}

/**
 * Predict risk for a target case at a specific historical point in time (asOfMs).
 * Strictly statistical and empirical; preserves unknown/null semantics and prevents future leakage.
 */
export function estimateHistoricalPredictiveRisk(
  targetCaseId: string,
  asOfMs: number,
  allEvents: readonly Event[] | Event[],
  allCases: readonly CaseInput[] | CaseInput[],
  options?: PredictiveRiskOptions
): PredictiveRiskAssessment {
  const minCohortSize = options?.minCohortSize ?? DEFAULT_MIN_COHORT_SIZE;
  const mandatoryActivities = options?.mandatoryActivities ?? [];

  // 1. Strict time bounding: exclude all events with tsMs > asOfMs
  const eventsUpToAsOf = filterEventsUpToAsOf(allEvents, asOfMs);

  // 2. Identify target case metadata (if known at asOfMs)
  const targetCaseInput = allCases.find((c) => c.caseId === targetCaseId);

  // If case opening time is after asOfMs, the case does not exist historically yet
  if (targetCaseInput?.openedAtMs !== null && targetCaseInput?.openedAtMs !== undefined) {
    if (targetCaseInput.openedAtMs > asOfMs) {
      return {
        caseId: targetCaseId,
        asOfMs,
        caseState: 'unknown',
        currentActivity: null,
        observedElapsedMs: null,
        observedWaitMs: null,
        observedActiveDurationMs: null,
        riskLevel: 'insufficient_evidence',
        basis: `Case ${targetCaseId} was not opened as of ${asOfMs}.`,
        cohort: {
          matchingStrategy: 'none',
          sampleSize: 0,
          matchingCriteria: { activity: null, priority: null, complexity: null },
        },
        thresholds: {
          medianWaitMs: null,
          p90WaitMs: null,
          medianElapsedMs: null,
          p90ElapsedMs: null,
        },
        controlRisk: {
          status: 'unknown',
          missingMandatoryActivities: [],
          details: 'Case not open at snapshot time.',
        },
        evidenceIds: [],
        limitations: DEFAULT_LIMITATIONS,
      };
    }
  }

  // 3. Determine target case historical state at asOfMs
  const targetCaseEvents = eventsUpToAsOf.filter((e) => e.caseId === targetCaseId);
  const targetState = determineHistoricalCaseState(
    targetCaseInput,
    targetCaseEvents,
    asOfMs,
    {
      sop: options?.sop,
      terminalActivities: options?.terminalActivities,
      allEvents,
    }
  );

  const evidenceIds = [...targetState.evidenceIds];

  // Check mandatory controls executed up to asOfMs
  const executedActivities = new Set(targetCaseEvents.map((e) => e.activity));
  const missingMandatory = mandatoryActivities.filter((act) => !executedActivities.has(act));

  let controlRiskStatus: ControlComplianceRisk = 'none';
  let controlRiskDetails = 'All evaluated mandatory controls satisfied or pending normal execution.';

  if (targetState.state === 'completed') {
    if (missingMandatory.length > 0) {
      controlRiskStatus = 'confirmed_violation';
      controlRiskDetails = `Case marked complete at or before asOfMs but omitted mandatory activities: ${missingMandatory.join(', ')}.`;
    }
  } else if (targetState.state === 'processing' || targetState.state === 'queued' || targetState.state === 'waiting') {
    if (missingMandatory.length > 0) {
      controlRiskStatus = 'pending_control';
      controlRiskDetails = `Case is in-progress; mandatory controls pending completion: ${missingMandatory.join(', ')}.`;
    }
  } else {
    controlRiskStatus = 'unknown';
    controlRiskDetails = 'Case state is unknown; control compliance cannot be confirmed.';
  }

  // If the state is unknown, return insufficient_evidence immediately
  if (targetState.state === 'unknown') {
    return {
      caseId: targetCaseId,
      asOfMs,
      caseState: 'unknown',
      currentActivity: null,
      observedElapsedMs: null,
      observedWaitMs: null,
      observedActiveDurationMs: null,
      riskLevel: 'insufficient_evidence',
      basis: `Target case ${targetCaseId} has no observable events or opening timestamp on or before asOfMs ${asOfMs}.`,
      cohort: {
        matchingStrategy: 'none',
        sampleSize: 0,
        matchingCriteria: { activity: null, priority: null, complexity: null },
      },
      thresholds: {
        medianWaitMs: null,
        p90WaitMs: null,
        medianElapsedMs: null,
        p90ElapsedMs: null,
      },
      controlRisk: {
        status: controlRiskStatus,
        missingMandatoryActivities: missingMandatory,
        details: controlRiskDetails,
      },
      evidenceIds,
      limitations: DEFAULT_LIMITATIONS,
    };
  }

  // 4. Build historical completed cohorts (excluding the target case itself)
  const completedHistorical = extractHistoricalCompletedCases(
    allEvents,
    allCases,
    asOfMs,
    {
      sop: options?.sop,
      terminalActivities: options?.terminalActivities,
      targetCaseId,
    }
  );

  const targetPriority = targetCaseInput?.priority ?? 'unknown';
  const targetComplexity = targetCaseInput?.complexity ?? 'unknown';
  // Use currentActivity if present, or fallback to last observed activity for cohort matching
  const targetActivity = targetState.currentActivity ?? (targetCaseEvents.length > 0 ? targetCaseEvents[targetCaseEvents.length - 1].activity : null);

  // 5. Cohort matching:
  // Step A: Exact cohort match (activity + priority + complexity)
  let matchedCohort: HistoricalCompletedCase[] = [];
  let matchingStrategy: 'exact' | 'activity_fallback' | 'none' = 'none';

  if (targetActivity) {
    const exactMatches = completedHistorical.filter(
      (c) =>
        c.activity === targetActivity &&
        c.priority === targetPriority &&
        c.complexity === targetComplexity
    );

    if (exactMatches.length >= minCohortSize) {
      matchedCohort = exactMatches;
      matchingStrategy = 'exact';
    } else {
      // Step B: Fall back to activity
      const activityFallback = completedHistorical.filter((c) => c.activity === targetActivity);
      if (activityFallback.length >= minCohortSize) {
        matchedCohort = activityFallback;
        matchingStrategy = 'activity_fallback';
      } else {
        matchedCohort = exactMatches.length > 0 ? exactMatches : activityFallback;
        matchingStrategy = exactMatches.length > 0 ? 'exact' : (activityFallback.length > 0 ? 'activity_fallback' : 'none');
      }
    }
  }

  // If still insufficient cohort, return insufficient_evidence
  if (matchedCohort.length < minCohortSize) {
    const limitations = [
      ...DEFAULT_LIMITATIONS,
      `Cohort size (${matchedCohort.length}) is below the required minimum sample size (${minCohortSize}). Statistical risk level cannot be reliably asserted.`,
    ];

    return {
      caseId: targetCaseId,
      asOfMs,
      caseState: targetState.state,
      currentActivity: targetState.currentActivity,
      observedElapsedMs: targetState.observedElapsedMs,
      observedWaitMs: targetState.observedWaitMs,
      observedActiveDurationMs: targetState.observedActiveDurationMs,
      riskLevel: 'insufficient_evidence',
      basis: `Insufficient historical cohort samples (found ${matchedCohort.length}, minimum required is ${minCohortSize}).`,
      cohort: {
        matchingStrategy,
        sampleSize: matchedCohort.length,
        matchingCriteria: {
          activity: targetActivity,
          priority: targetPriority !== 'unknown' ? targetPriority : null,
          complexity: targetComplexity !== 'unknown' ? targetComplexity : null,
        },
      },
      thresholds: {
        medianWaitMs: null,
        p90WaitMs: null,
        medianElapsedMs: null,
        p90ElapsedMs: null,
      },
      controlRisk: {
        status: controlRiskStatus,
        missingMandatoryActivities: missingMandatory,
        details: controlRiskDetails,
      },
      evidenceIds,
      limitations,
    };
  }

  // Include cohort evidence IDs
  for (const c of matchedCohort) {
    evidenceIds.push(...c.evidenceIds);
  }

  // 6. Empirical percentile calculation on cohort wait and elapsed durations
  const waitTimes = matchedCohort.map((c) => c.waitMs).sort((a, b) => a - b);
  const elapsedTimes = matchedCohort.map((c) => c.elapsedMs).sort((a, b) => a - b);

  const medianWaitMs = calculatePercentile(waitTimes, 50);
  const p90WaitMs = calculatePercentile(waitTimes, 90);
  const medianElapsedMs = calculatePercentile(elapsedTimes, 50);
  const p90ElapsedMs = calculatePercentile(elapsedTimes, 90);

  // 7. Evaluate risk level against empirical thresholds
  const currentWait = targetState.observedWaitMs ?? 0;
  let riskLevel: PredictiveRiskLevel = 'low';
  let basis = 'Observed wait duration is within the empirical median for historical peers.';

  if (controlRiskStatus === 'confirmed_violation') {
    riskLevel = 'critical';
    basis = `Confirmed control violation: missing mandatory activities (${missingMandatory.join(', ')}).`;
  } else if (p90WaitMs !== null && currentWait > p90WaitMs) {
    riskLevel = 'high';
    basis = `Observed waiting time (${currentWait} ms) exceeds the historical p90 benchmark (${p90WaitMs} ms) across ${matchedCohort.length} cohort cases.`;
  } else if (medianWaitMs !== null && currentWait > medianWaitMs) {
    riskLevel = 'moderate';
    basis = `Observed waiting time (${currentWait} ms) exceeds the historical median (${medianWaitMs} ms) across ${matchedCohort.length} cohort cases.`;
  }

  return {
    caseId: targetCaseId,
    asOfMs,
    caseState: targetState.state,
    currentActivity: targetState.currentActivity,
    observedElapsedMs: targetState.observedElapsedMs,
    observedWaitMs: targetState.observedWaitMs,
    observedActiveDurationMs: targetState.observedActiveDurationMs,
    riskLevel,
    basis,
    cohort: {
      matchingStrategy,
      sampleSize: matchedCohort.length,
      matchingCriteria: {
        activity: targetActivity,
        priority: targetPriority !== 'unknown' ? targetPriority : null,
        complexity: targetComplexity !== 'unknown' ? targetComplexity : null,
      },
    },
    thresholds: {
      medianWaitMs,
      p90WaitMs,
      medianElapsedMs,
      p90ElapsedMs,
    },
    controlRisk: {
      status: controlRiskStatus,
      missingMandatoryActivities: missingMandatory,
      details: controlRiskDetails,
    },
    evidenceIds: Array.from(new Set(evidenceIds)),
    limitations: DEFAULT_LIMITATIONS,
  };
}

/**
 * Compute canonical historical risk response across all eligible active cases for a dataset at asOfMs.
 */
export function computeDatasetHistoricalRisks(
  dataset: DeepReadonly<NormalizedDataset> | NormalizedDataset,
  asOfMs: number,
  options?: PredictiveRiskOptions
): RiskResponse {
  const cases = dataset.cases;
  const events = dataset.events;
  const sop = dataset.sop;
  const risks: Risk[] = [];
  const findings: Finding[] = [];

  const candidateCases = cases.filter((c) => {
    if (typeof c.openedAtMs === 'number' && Number.isFinite(c.openedAtMs)) {
      return c.openedAtMs <= asOfMs;
    }
    return events.some((e) => e.caseId === c.caseId && typeof e.tsMs === 'number' && e.tsMs <= asOfMs);
  });

  for (const c of candidateCases) {
    const assessment = estimateHistoricalPredictiveRisk(
      c.caseId,
      asOfMs,
      events as Event[],
      cases as CaseInput[],
      { ...options, sop: sop as SOPStep[] }
    );

    // Completed cases do not receive in-flight predictive risk
    if (assessment.caseState === 'completed') {
      continue;
    }

    const canonicalState: 'waiting' | 'processing' | 'unknown' =
      assessment.caseState === 'processing'
        ? 'processing'
        : assessment.caseState === 'waiting' || assessment.caseState === 'queued'
        ? 'waiting'
        : 'unknown';

    const canonicalLevel: 'normal' | 'watch' | 'high' | 'unknown' =
      assessment.riskLevel === 'insufficient_evidence'
        ? 'unknown'
        : assessment.riskLevel === 'high' || assessment.riskLevel === 'critical'
        ? 'high'
        : assessment.riskLevel === 'moderate'
        ? 'watch'
        : 'normal';

    const elapsedMin = assessment.observedElapsedMs !== null
      ? assessment.observedElapsedMs / 60000
      : null;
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

    const risk: Risk = {
      caseId: c.caseId,
      asOfMs,
      state: canonicalState,
      activity: assessment.currentActivity,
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
    };

    risks.push(risk);

    if (canonicalLevel === 'high') {
      findings.push({
        id: `finding-risk-${c.caseId}-${asOfMs}`,
        datasetId: dataset.datasetId,
        kind: 'hypothesis',
        title: `Elevated delay risk for case ${c.caseId}`,
        value: elapsedMin,
        unit: 'minutes',
        sampleSize: risk.sampleSize,
        method: 'Historical cohort empirical percentile comparison',
        filter: { asOfMs },
        caseIds: [c.caseId],
        eventIds: risk.eventIds,
        ruleIds: [],
        limitations: risk.limitations,
        recommendation: `Inspect case ${c.caseId} at activity ${risk.activity ?? 'pending'}; observed wait duration exceeds historical p90.`,
        quality: 'complete',
      });
    }
  }

  risks.sort((a, b) => a.caseId.localeCompare(b.caseId));

  return {
    asOfMs,
    trainingCutoffMs: asOfMs,
    risks,
    findings,
    limitations: DEFAULT_LIMITATIONS,
  };
}
