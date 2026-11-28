import type { Event, CaseInput } from '../../contracts';
import { calculatePercentile } from '../analytics';

export type HistoricalCaseState = 'queued' | 'processing' | 'completed' | 'unknown';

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
}

const DEFAULT_MIN_COHORT_SIZE = 5;
const DEFAULT_LIMITATIONS = [
  'Historical statistical correlation only; does not claim causality, fault, or individual actor responsibility.',
  'Predictions are conditioned strictly on information available up to the given asOfMs cutoff timestamp.',
  'Empirical waiting-time and elapsed duration distributions may reflect seasonal or batching variations.',
];

/**
 * Filter events strictly up to asOfMs to prevent future-event leakage.
 */
export function filterEventsUpToAsOf(events: Event[], asOfMs: number): Event[] {
  return events
    .filter((e) => typeof e.tsMs === 'number' && Number.isFinite(e.tsMs) && e.tsMs <= asOfMs)
    .sort((a, b) => a.tsMs - b.tsMs || a.sourceRow - b.sourceRow);
}

/**
 * Determine the historical case state at asOfMs based only on events and opening time <= asOfMs.
 */
export function determineHistoricalCaseState(
  caseMeta: CaseInput | undefined,
  eventsUpToAsOf: Event[],
  asOfMs: number
): {
  state: HistoricalCaseState;
  currentActivity: string | null;
  observedElapsedMs: number | null;
  observedWaitMs: number | null;
  observedActiveDurationMs: number | null;
  evidenceIds: string[];
} {
  const caseEvents = eventsUpToAsOf.filter(
    (e) => !caseMeta || e.caseId === caseMeta.caseId
  );

  const evidenceIds = caseEvents.map((e) => e.eventId);

  const openedAtMs = caseMeta?.openedAtMs ?? null;
  const hasOpening = openedAtMs !== null && openedAtMs <= asOfMs;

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

  const firstEventTs = caseEvents[0].tsMs;
  const effectiveStartMs = hasOpening ? Math.min(openedAtMs!, firstEventTs) : firstEventTs;
  const observedElapsedMs = Math.max(0, asOfMs - effectiveStartMs);

  const lastEvent = caseEvents[caseEvents.length - 1];

  let state: HistoricalCaseState = 'processing';
  let currentActivity: string | null = lastEvent.activity;

  const activityStarts: Record<string, number> = {};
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
    state = 'completed';
    currentActivity = lastEvent.activity;
  } else {
    state = 'processing';
    currentActivity = lastEvent.activity;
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
  asOfMs: number
): HistoricalCompletedCase[] {
  const casesMap = new Map(allCases.map((c) => [c.caseId, c]));
  const eventsByCase = new Map<string, Event[]>();

  for (const ev of allEventsUpToAsOf) {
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

    const caseInput = casesMap.get(caseId);
    const openedAtMs = caseInput?.openedAtMs ?? null;

    let hasUnclosedStarts = false;
    const activityStarts: Record<string, number> = {};
    let totalActiveMs = 0;

    for (const ev of events) {
      if (ev.lifecycle === 'Start') {
        activityStarts[ev.stepInstance] = ev.tsMs;
      } else if (ev.lifecycle === 'Complete') {
        const start = activityStarts[ev.stepInstance];
        if (start !== undefined && ev.tsMs >= start) {
          totalActiveMs += (ev.tsMs - start);
          delete activityStarts[ev.stepInstance];
        }
      }
    }

    hasUnclosedStarts = Object.keys(activityStarts).length > 0;
    const lastEv = events[events.length - 1];

    if (!hasUnclosedStarts && lastEv.lifecycle === 'Complete') {
      const firstEventTs = events[0].tsMs;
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
        evidenceIds: events.map((e) => e.eventId),
      });
    }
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
  const targetState = determineHistoricalCaseState(targetCaseInput, targetCaseEvents, asOfMs);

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
  } else if (targetState.state === 'processing' || targetState.state === 'queued') {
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
    eventsUpToAsOf.filter((e) => e.caseId !== targetCaseId),
    allCases,
    asOfMs
  );

  const targetPriority = targetCaseInput?.priority ?? 'unknown';
  const targetComplexity = targetCaseInput?.complexity ?? 'unknown';
  const targetActivity = targetState.currentActivity;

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
      currentActivity: targetActivity,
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
