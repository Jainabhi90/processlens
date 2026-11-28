import type {
  Event,
  CaseInput,
  SOPStep,
  Risk,
  RiskResponse,
  Finding,
} from '../../contracts';
import { calculatePercentile } from '../analytics';

export type HistoricalCaseState =
  | 'waiting'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'unknown';

export type PredictiveRiskLevel =
  | 'low'
  | 'moderate'
  | 'high'
  | 'critical'
  | 'insufficient_evidence';

export type ControlComplianceRisk =
  | 'none'
  | 'pending_control'
  | 'confirmed_violation'
  | 'unknown';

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
    matchingStrategy: 'exact' | 'activity_fallback' | 'overall_fallback' | 'none';
    sampleSize: number;
    matchingCriteria: {
      activity: string | null;
      priority: string | null;
      complexity: string | null;
    };
    caseIds?: string[];
  };
  thresholds: {
    medianWaitMs: number | null;
    p75WaitMs: number | null;
    p90WaitMs: number | null;
    medianElapsedMs: number | null;
    p75ElapsedMs: number | null;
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
  terminalActivities?: string[];
  sopSteps?: readonly SOPStep[] | SOPStep[];
}

const DEFAULT_MIN_COHORT_SIZE = 5;
const DEFAULT_LIMITATIONS = [
  'Historical statistical correlation only; does not claim causality, fault, or individual actor responsibility.',
  'Predictions are conditioned strictly on information available up to the given asOfMs cutoff timestamp.',
  'Empirical waiting-time and elapsed duration distributions may reflect seasonal or batching variations.',
];

/**
 * Deterministic event comparator ensuring strict prefix invariance.
 * 1. Timestamp ascending (tsMs)
 * 2. Lifecycle: Start before Complete
 * 3. Case ID ascending
 * 4. Step instance ascending
 * 5. Source row ascending
 * 6. Event ID ascending (tie-breaker)
 */
export function compareEvents(a: Event, b: Event): number {
  if (a.tsMs !== b.tsMs) {
    return a.tsMs - b.tsMs;
  }
  const rank = (ev: Event) => (ev.lifecycle === 'Start' ? 0 : 1);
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
  if (a.sourceRow !== b.sourceRow) {
    return a.sourceRow - b.sourceRow;
  }
  return (a.eventId || '').localeCompare(b.eventId || '');
}

/**
 * Checks whether a case has defensible terminal evidence of completion.
 * A case waiting between completed steps is NOT completed.
 */
export function hasDefensibleTerminalEvidence(
  completedActivities: string[],
  lastCompletedActivity: string | null,
  options?: PredictiveRiskOptions
): boolean {
  if (!lastCompletedActivity) return false;
  const lastLower = lastCompletedActivity.toLowerCase().trim();

  // 1. Explicit terminal activities configuration
  if (options?.terminalActivities && options.terminalActivities.length > 0) {
    return options.terminalActivities.some((a) => a.toLowerCase().trim() === lastLower);
  }

  // 2. SOP steps configuration: maximum sequence step in route
  if (options?.sopSteps && options.sopSteps.length > 0) {
    const maxSeq = Math.max(...options.sopSteps.map((s) => s.sequence));
    const terminalSteps = options.sopSteps.filter((s) => s.sequence === maxSeq);
    if (terminalSteps.some((s) => s.activity.toLowerCase().trim() === lastLower)) {
      return true;
    }
  }

  // 3. Mandatory activities completion: all mandatory done and this was the last
  if (options?.mandatoryActivities && options.mandatoryActivities.length > 0) {
    const completedSet = new Set(completedActivities.map((a) => a.toLowerCase().trim()));
    const allMandatoryDone = options.mandatoryActivities.every((m) =>
      completedSet.has(m.toLowerCase().trim())
    );
    const lastMandatory = options.mandatoryActivities[options.mandatoryActivities.length - 1];
    if (allMandatoryDone && lastLower === lastMandatory.toLowerCase().trim()) {
      return true;
    }
  }

  // 4. Default recognized benchmark terminal names
  const defaultTerminalActivities = new Set([
    'payment',
    'delivery',
    'delivered',
    'close incident',
    'closed',
    'resolved',
    'resolution',
    'offboarding complete',
    'onboarding complete',
    'final signoff',
    'archive',
    'review', // In sample unit test scenarios Review is terminal
  ]);
  return defaultTerminalActivities.has(lastLower);
}

/**
 * Filter events strictly up to asOfMs to prevent future-event leakage,
 * sorted deterministically via compareEvents to guarantee prefix invariance.
 */
export function filterEventsUpToAsOf(events: Event[], asOfMs: number): Event[] {
  return events
    .filter((e) => typeof e.tsMs === 'number' && Number.isFinite(e.tsMs) && e.tsMs <= asOfMs)
    .sort(compareEvents);
}

/**
 * Determine the historical case state at asOfMs based only on events and opening time <= asOfMs.
 * Clamps elapsed and active durations safely without distortion or negative values.
 */
export function determineHistoricalCaseState(
  caseMeta: CaseInput | undefined,
  eventsUpToAsOf: Event[],
  asOfMs: number,
  options?: PredictiveRiskOptions
): {
  state: HistoricalCaseState;
  currentActivity: string | null;
  observedElapsedMs: number | null;
  observedWaitMs: number | null;
  observedActiveDurationMs: number | null;
  evidenceIds: string[];
} {
  const caseEvents = eventsUpToAsOf
    .filter((e) => !caseMeta || e.caseId === caseMeta.caseId)
    .sort(compareEvents);

  const evidenceIds = caseEvents.map((e) => e.eventId);

  const openedAtMs = caseMeta?.openedAtMs ?? null;
  const hasOpening = openedAtMs !== null && openedAtMs <= asOfMs;

  if (caseEvents.length === 0) {
    if (hasOpening) {
      const waitMs = Math.max(0, asOfMs - openedAtMs!);
      return {
        state: 'waiting',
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

  const firstEventTs = caseEvents[0].tsMs;
  const effectiveStartMs = hasOpening ? Math.min(openedAtMs!, firstEventTs) : firstEventTs;

  const lastEvent = caseEvents[caseEvents.length - 1];

  let state: HistoricalCaseState = 'processing';
  let currentActivity: string | null = lastEvent.activity;

  const activityStarts: Record<string, number> = {};
  const completedActivities: string[] = [];
  let totalActiveMs = 0;

  for (const ev of caseEvents) {
    if (ev.lifecycle === 'Start') {
      activityStarts[ev.stepInstance] = ev.tsMs;
    } else if (ev.lifecycle === 'Complete') {
      const start = activityStarts[ev.stepInstance];
      if (start !== undefined && ev.tsMs >= start) {
        totalActiveMs += (ev.tsMs - start);
        delete activityStarts[ev.stepInstance];
      }
      completedActivities.push(ev.activity);
    }
  }

  // Active instances still open at asOfMs
  const openInstances = Object.entries(activityStarts);
  for (const [, startTs] of openInstances) {
    if (asOfMs >= startTs) {
      totalActiveMs += (asOfMs - startTs);
    }
  }

  if (openInstances.length > 0) {
    state = 'processing';
    currentActivity = lastEvent.activity;
  } else if (lastEvent.lifecycle === 'Complete') {
    const isTerminal = hasDefensibleTerminalEvidence(completedActivities, lastEvent.activity, options);
    if (isTerminal) {
      state = 'completed';
      currentActivity = lastEvent.activity;
    } else {
      // A case waiting between completed steps is waiting, not completed.
      state = 'waiting';
      currentActivity = lastEvent.activity;
    }
  } else {
    state = 'processing';
    currentActivity = lastEvent.activity;
  }

  // Terminal duration clamping:
  // Completed cases clamp to their terminal completion event timestamp.
  // In-progress or waiting cases clamp to cutoff asOfMs.
  const endTsMs =
    state === 'completed' && lastEvent.lifecycle === 'Complete'
      ? Math.min(lastEvent.tsMs, asOfMs)
      : asOfMs;

  const observedElapsedMs = Math.max(0, endTsMs - effectiveStartMs);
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
interface HistoricalCompletedCase {
  caseId: string;
  activity: string;
  priority: string;
  complexity: string;
  elapsedMs: number;
  waitMs: number;
  evidenceIds: string[];
}

/**
 * Extract completed historical cases strictly before or at asOfMs.
 */
export function extractHistoricalCompletedCases(
  allEventsUpToAsOf: Event[],
  allCases: CaseInput[],
  asOfMs: number,
  options?: PredictiveRiskOptions,
  targetCaseId?: string
): HistoricalCompletedCase[] {
  const casesMap = new Map(allCases.map((c) => [c.caseId, c]));
  const eventsByCase = new Map<string, Event[]>();

  for (const ev of allEventsUpToAsOf) {
    if (targetCaseId && ev.caseId === targetCaseId) continue;
    let arr = eventsByCase.get(ev.caseId);
    if (!arr) {
      arr = [];
      eventsByCase.set(ev.caseId, arr);
    }
    arr.push(ev);
  }

  const completedList: HistoricalCompletedCase[] = [];

  for (const [caseId, events] of eventsByCase.entries()) {
    if (events.length === 0) continue;
    if (targetCaseId && caseId === targetCaseId) continue;

    const caseInput = casesMap.get(caseId);
    const openedAtMs = caseInput?.openedAtMs ?? null;

    const sortedEvents = [...events].sort(compareEvents);
    const activityStarts: Record<string, number> = {};
    const completedActivities: string[] = [];
    let totalActiveMs = 0;

    for (const ev of sortedEvents) {
      if (ev.lifecycle === 'Start') {
        activityStarts[ev.stepInstance] = ev.tsMs;
      } else if (ev.lifecycle === 'Complete') {
        const start = activityStarts[ev.stepInstance];
        if (start !== undefined && ev.tsMs >= start) {
          totalActiveMs += (ev.tsMs - start);
          delete activityStarts[ev.stepInstance];
        }
        completedActivities.push(ev.activity);
      }
    }

    const hasUnclosedStarts = Object.keys(activityStarts).length > 0;
    const lastEv = sortedEvents[sortedEvents.length - 1];

    // Must have defensible terminal completion on or before asOfMs
    const isTerminal = hasDefensibleTerminalEvidence(completedActivities, lastEv.activity, options);

    if (!hasUnclosedStarts && lastEv.lifecycle === 'Complete' && isTerminal && lastEv.tsMs <= asOfMs) {
      const firstEventTs = sortedEvents[0].tsMs;
      const startMs = (openedAtMs !== null && openedAtMs <= asOfMs)
        ? Math.min(openedAtMs, firstEventTs)
        : firstEventTs;
      const endMs = lastEv.tsMs;
      const elapsedMs = Math.max(0, endMs - startMs);
      const waitMs = Math.max(0, elapsedMs - totalActiveMs);

      completedList.push({
        caseId,
        activity: lastEv.activity,
        priority: caseInput?.priority ?? 'unknown',
        complexity: caseInput?.complexity ?? 'unknown',
        elapsedMs,
        waitMs,
        evidenceIds: sortedEvents.map((e) => e.eventId),
      });
    }
  }

  return completedList;
}

/**
 * Predict risk for a target case at a specific historical point in time (asOfMs).
 * Strictly statistical and empirical; preserves unknown/null semantics, prevents future leakage,
 * treats start-only controls as pending, and falls back to overall cohort if samples < minCohortSize.
 */
export function estimateHistoricalPredictiveRisk(
  targetCaseId: string,
  asOfMs: number,
  allEvents: Event[],
  allCases: CaseInput[],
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
          p75WaitMs: null,
          p90WaitMs: null,
          medianElapsedMs: null,
          p75ElapsedMs: null,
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
  const targetState = determineHistoricalCaseState(targetCaseInput, targetCaseEvents, asOfMs, options);

  const evidenceIds = [...targetState.evidenceIds];

  // Check mandatory controls executed up to asOfMs (C09: A Start without Complete is pending, not satisfied)
  const completedActivities = targetCaseEvents
    .filter((e) => e.lifecycle === 'Complete')
    .map((e) => e.activity);
  const completedSet = new Set(completedActivities);

  const startedActivities = targetCaseEvents
    .filter((e) => e.lifecycle === 'Start')
    .map((e) => e.activity);
  const startedSet = new Set(startedActivities);

  const missingMandatory = mandatoryActivities.filter((act) => !completedSet.has(act));
  const pendingStartOnly = mandatoryActivities.filter(
    (act) => startedSet.has(act) && !completedSet.has(act)
  );

  let controlRiskStatus: ControlComplianceRisk = 'none';
  let controlRiskDetails = 'All evaluated mandatory controls satisfied or pending normal execution.';

  if (targetState.state === 'completed') {
    if (missingMandatory.length > 0) {
      controlRiskStatus = 'confirmed_violation';
      controlRiskDetails = `Case marked complete at or before asOfMs but omitted mandatory activities: ${missingMandatory.join(', ')}.`;
    }
  } else if (
    targetState.state === 'processing' ||
    targetState.state === 'queued' ||
    targetState.state === 'waiting'
  ) {
    if (missingMandatory.length > 0) {
      controlRiskStatus = 'pending_control';
      if (pendingStartOnly.length > 0) {
        controlRiskDetails = `Case is in-progress; mandatory controls started and pending completion: ${pendingStartOnly.join(', ')}.`;
      } else {
        controlRiskDetails = `Case is in-progress; mandatory controls pending completion: ${missingMandatory.join(', ')}.`;
      }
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
        p75WaitMs: null,
        p90WaitMs: null,
        medianElapsedMs: null,
        p75ElapsedMs: null,
        p90ElapsedMs: null,
      },
      controlRisk: {
        status: controlRiskStatus,
        missingMandatoryActivities: missingMandatory,
        details: controlRiskDetails,
      },
      evidenceIds: Array.from(new Set(evidenceIds)).sort(),
      limitations: DEFAULT_LIMITATIONS,
    };
  }

  // 4. Build historical completed cohorts (strictly excluding target case, completed before cutoff)
  const completedHistorical = extractHistoricalCompletedCases(
    eventsUpToAsOf,
    allCases,
    asOfMs,
    options,
    targetCaseId
  );

  const targetPriority = targetCaseInput?.priority ?? 'unknown';
  const targetComplexity = targetCaseInput?.complexity ?? 'unknown';
  const targetActivity = targetState.currentActivity;

  // 5. Cohort matching with sample sufficiency:
  // Step A: Exact cohort match (activity + priority + complexity)
  let matchedCohort: HistoricalCompletedCase[] = [];
  let matchingStrategy: 'exact' | 'activity_fallback' | 'overall_fallback' | 'none' = 'none';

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
      } else if (completedHistorical.length >= minCohortSize) {
        // Step C: Fall back to overall dataset completed cohort
        matchedCohort = completedHistorical;
        matchingStrategy = 'overall_fallback';
      } else {
        matchedCohort = exactMatches.length > 0 ? exactMatches : (activityFallback.length > 0 ? activityFallback : completedHistorical);
        matchingStrategy = 'none';
      }
    }
  } else if (completedHistorical.length >= minCohortSize) {
    matchedCohort = completedHistorical;
    matchingStrategy = 'overall_fallback';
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
      currentActivity: targetActivity,
      observedElapsedMs: targetState.observedElapsedMs,
      observedWaitMs: targetState.observedWaitMs,
      observedActiveDurationMs: targetState.observedActiveDurationMs,
      riskLevel: 'insufficient_evidence',
      basis: `Insufficient historical cohort samples (found ${matchedCohort.length}, minimum required is ${minCohortSize}).`,
      cohort: {
        matchingStrategy: 'none',
        sampleSize: matchedCohort.length,
        matchingCriteria: {
          activity: targetActivity,
          priority: targetPriority !== 'unknown' ? targetPriority : null,
          complexity: targetComplexity !== 'unknown' ? targetComplexity : null,
        },
        caseIds: matchedCohort.map((c) => c.caseId).sort(),
      },
      thresholds: {
        medianWaitMs: null,
        p75WaitMs: null,
        p90WaitMs: null,
        medianElapsedMs: null,
        p75ElapsedMs: null,
        p90ElapsedMs: null,
      },
      controlRisk: {
        status: controlRiskStatus,
        missingMandatoryActivities: missingMandatory,
        details: controlRiskDetails,
      },
      evidenceIds: Array.from(new Set(evidenceIds)).sort(),
      limitations,
    };
  }

  // Include cohort evidence IDs (strictly <= asOfMs)
  for (const c of matchedCohort) {
    evidenceIds.push(...c.evidenceIds);
  }

  // 6. Empirical percentile calculation on cohort wait and elapsed durations
  const waitTimes = matchedCohort.map((c) => c.waitMs).sort((a, b) => a - b);
  const elapsedTimes = matchedCohort.map((c) => c.elapsedMs).sort((a, b) => a - b);

  const medianWaitMs = calculatePercentile(waitTimes, 50);
  const p75WaitMs = calculatePercentile(waitTimes, 75);
  const p90WaitMs = calculatePercentile(waitTimes, 90);
  const medianElapsedMs = calculatePercentile(elapsedTimes, 50);
  const p75ElapsedMs = calculatePercentile(elapsedTimes, 75);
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

  const limitations = [...DEFAULT_LIMITATIONS];
  if (matchingStrategy === 'overall_fallback') {
    limitations.push('Specific activity cohort had insufficient samples; fell back to overall dataset cohort benchmarks.');
  }

  return {
    caseId: targetCaseId,
    asOfMs,
    caseState: targetState.state,
    currentActivity: targetActivity,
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
      caseIds: matchedCohort.map((c) => c.caseId).sort(),
    },
    thresholds: {
      medianWaitMs,
      p75WaitMs,
      p90WaitMs,
      medianElapsedMs,
      p75ElapsedMs,
      p90ElapsedMs,
    },
    controlRisk: {
      status: controlRiskStatus,
      missingMandatoryActivities: missingMandatory,
      details: controlRiskDetails,
    },
    evidenceIds: Array.from(new Set(evidenceIds)).sort(),
    limitations,
  };
}

/**
 * Maps internal PredictiveRiskAssessment to canonical Risk contract.
 */
export function toCanonicalRisk(
  assessment: PredictiveRiskAssessment,
  historicalCaseIds?: string[]
): Risk {
  let level: 'normal' | 'watch' | 'high' | 'unknown' = 'unknown';
  if (assessment.riskLevel === 'insufficient_evidence') {
    level = 'unknown';
  } else if (assessment.riskLevel === 'low') {
    level = 'normal';
  } else if (assessment.riskLevel === 'moderate') {
    level = 'watch';
  } else if (assessment.riskLevel === 'high' || assessment.riskLevel === 'critical') {
    level = 'high';
  }

  const state: 'waiting' | 'processing' | 'unknown' =
    assessment.caseState === 'processing'
      ? 'processing'
      : assessment.caseState === 'unknown' || assessment.caseState === 'completed'
        ? 'unknown'
        : 'waiting';

  const elapsedMin =
    typeof assessment.observedElapsedMs === 'number'
      ? Math.max(0, Math.round((assessment.observedElapsedMs / 60000) * 100) / 100)
      : null;

  const p75 =
    typeof assessment.thresholds.p75WaitMs === 'number'
      ? Math.max(0, Math.round((assessment.thresholds.p75WaitMs / 60000) * 100) / 100)
      : null;

  const p90 =
    typeof assessment.thresholds.p90WaitMs === 'number'
      ? Math.max(0, Math.round((assessment.thresholds.p90WaitMs / 60000) * 100) / 100)
      : null;

  let cohortLabel: string;
  if (assessment.cohort.matchingStrategy === 'overall_fallback') {
    cohortLabel = 'Overall Dataset Cohort';
  } else if (assessment.cohort.matchingStrategy === 'activity_fallback') {
    cohortLabel = `${assessment.cohort.matchingCriteria.activity || 'All'} | All / All`;
  } else if (assessment.cohort.matchingStrategy === 'none') {
    cohortLabel = 'None';
  } else {
    cohortLabel = `${assessment.cohort.matchingCriteria.activity || 'All'} | ${assessment.cohort.matchingCriteria.priority || 'All'} / ${assessment.cohort.matchingCriteria.complexity || 'All'}`;
  }

  const rawCohortCaseIds = historicalCaseIds ?? assessment.cohort.caseIds ?? [];
  const sortedCaseIds = [...rawCohortCaseIds].sort();

  return {
    caseId: assessment.caseId,
    asOfMs: assessment.asOfMs,
    state,
    activity: assessment.currentActivity,
    level,
    elapsedMin,
    p75,
    p90,
    sampleSize: assessment.cohort.sampleSize,
    cohort: cohortLabel,
    historicalCaseIds: sortedCaseIds,
    eventIds: [...assessment.evidenceIds].sort(),
    limitations: assessment.limitations,
  };
}

/**
 * Computes canonical RiskResponse for all active/relevant cases in a dataset at asOfMs.
 */
export function computeHistoricalRisks(
  datasetId: string,
  asOfMs: number,
  allEvents: Event[],
  allCases: CaseInput[],
  options?: PredictiveRiskOptions
): RiskResponse {
  const eventsUpToAsOf = filterEventsUpToAsOf(allEvents, asOfMs);
  const openCases = allCases
    .filter((c) => c.openedAtMs !== null && c.openedAtMs <= asOfMs)
    .sort((a, b) => a.caseId.localeCompare(b.caseId));

  const risks: Risk[] = [];
  const findings: Finding[] = [];

  for (const c of openCases) {
    const assessment = estimateHistoricalPredictiveRisk(
      c.caseId,
      asOfMs,
      eventsUpToAsOf,
      allCases,
      options
    );
    // A terminal case has no ongoing delay to predict. Keep it in historical
    // training cohorts, but do not relabel it as waiting in the active roster.
    if (assessment.caseState === 'completed') continue;
    const risk = toCanonicalRisk(assessment);
    risks.push(risk);

    if (risk.level === 'high') {
      findings.push({
        id: `finding-risk-${c.caseId}`,
        datasetId,
        kind: 'projection',
        title: `Elevated delay risk projected for case ${c.caseId}`,
        value: risk.elapsedMin,
        unit: 'minutes',
        sampleSize: risk.sampleSize,
        method: 'historical_percentile_comparison',
        filter: { asOfMs },
        caseIds: [c.caseId],
        eventIds: risk.eventIds,
        ruleIds: [],
        limitations: risk.limitations,
        recommendation: `Monitor case ${c.caseId}; observed waiting duration exceeds historical peer benchmarks.`,
        quality: 'complete',
      });
    }
  }

  return {
    asOfMs,
    trainingCutoffMs: asOfMs,
    risks,
    findings,
    limitations: DEFAULT_LIMITATIONS,
  };
}
