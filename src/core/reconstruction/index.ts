import type { Activity, CaseInput, CaseResult, Event } from '../../contracts';

export interface ReconstructionOptions {
  /** Optional fallback route name if not determined upstream */
  defaultRoute?: string;
}

/**
 * Pure helper to parse an integer from a step key if it consists strictly of digits.
 * Returns null if the step key is non-numeric.
 */
function parseNumericKey(key: string): number | null {
  const trimmed = key.trim();
  if (/^-?\d+$/.test(trimmed)) {
    const val = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(val) ? val : null;
  }
  return null;
}

/**
 * Deterministic activity instance comparator.
 * Sort criteria:
 * 1. Start or available observed timestamp (ascending)
 * 2. Numeric step key when applicable
 * 3. Lexical step key
 * 4. Stable event ID tie-break
 */
export function compareActivityInstances(a: Activity, b: Activity): number {
  // 1. Start or available observed timestamp
  const aTime = a.startMs ?? a.endMs ?? 0;
  const bTime = b.startMs ?? b.endMs ?? 0;
  if (aTime !== bTime) {
    return aTime - bTime;
  }

  // 2. Numeric step key when applicable
  const aNum = parseNumericKey(a.key);
  const bNum = parseNumericKey(b.key);
  if (aNum !== null && bNum !== null) {
    if (aNum !== bNum) {
      return aNum - bNum;
    }
  } else if (aNum !== null) {
    return -1;
  } else if (bNum !== null) {
    return 1;
  }

  // 3. Lexical step key
  const keyComp = a.key.localeCompare(b.key);
  if (keyComp !== 0) {
    return keyComp;
  }

  // 4. Stable event ID tie-break
  const aEventId = a.startEventId ?? a.endEventId ?? '';
  const bEventId = b.startEventId ?? b.endEventId ?? '';
  return aEventId.localeCompare(bEventId);
}

/**
 * Helper to determine if an activity instance is validly completed.
 * Valid completed instance must have:
 * - valid startMs and endMs (neither null)
 * - endMs >= startMs (non-negative processing duration)
 * - no missing start/complete or corrupted lifecycle/mismatch
 */
export function isValidCompletedInstance(act: Activity): boolean {
  if (act.startMs === null || act.endMs === null) {
    return false;
  }
  if (act.endMs < act.startMs) {
    return false;
  }
  if (act.flags.includes('MISSING_START') || act.flags.includes('MISSING_COMPLETE')) {
    return false;
  }
  if (act.flags.includes('CONFLICTING_LIFECYCLE') || act.flags.includes('ACTIVITY_MISMATCH')) {
    return false;
  }
  if (act.flags.includes('NEGATIVE_PROCESSING')) {
    return false;
  }
  return true;
}

/**
 * Reconstructs lifecycle activities for a single case given its raw events.
 * Deterministic, pure function without external dependencies.
 */
export function pairLifecycleEvents(events: readonly Event[]): Activity[] {
  // Group records by stepInstance
  const stepMap = new Map<string, Event[]>();
  for (const ev of events) {
    let list = stepMap.get(ev.stepInstance);
    if (!list) {
      list = [];
      stepMap.set(ev.stepInstance, list);
    }
    list.push(ev);
  }

  const activities: Activity[] = [];

  for (const [stepKey, records] of stepMap.entries()) {
    const startRecords: Event[] = [];
    const completeRecords: Event[] = [];

    for (const rec of records) {
      if (rec.lifecycle === 'Start') {
        startRecords.push(rec);
      } else if (rec.lifecycle === 'Complete') {
        completeRecords.push(rec);
      }
    }

    // Sort to break ties deterministically within stepInstance
    startRecords.sort((a, b) => a.tsMs - b.tsMs || a.eventId.localeCompare(b.eventId));
    completeRecords.sort((a, b) => a.tsMs - b.tsMs || a.eventId.localeCompare(b.eventId));

    const flags: string[] = [];

    const hasStart = startRecords.length > 0;
    const hasComplete = completeRecords.length > 0;

    let startMs: number | null = null;
    let endMs: number | null = null;
    let startEventId: string | null = null;
    let endEventId: string | null = null;
    let activityName = 'Unknown';

    if (!hasStart && hasComplete) {
      flags.push('MISSING_START');
      const comp = completeRecords[0];
      endMs = comp.tsMs;
      endEventId = comp.eventId;
      activityName = comp.activity;
    } else if (hasStart && !hasComplete) {
      flags.push('MISSING_COMPLETE');
      const st = startRecords[0];
      startMs = st.tsMs;
      startEventId = st.eventId;
      activityName = st.activity;
    } else if (hasStart && hasComplete) {
      const st = startRecords[0];
      const comp = completeRecords[0];
      startMs = st.tsMs;
      startEventId = st.eventId;
      endMs = comp.tsMs;
      endEventId = comp.eventId;
      activityName = st.activity;

      if (st.activity !== comp.activity) {
        flags.push('ACTIVITY_MISMATCH');
      }
    }

    if (startRecords.length > 1 || completeRecords.length > 1) {
      flags.push('CONFLICTING_LIFECYCLE');
    }

    activities.push({
      key: stepKey,
      name: activityName,
      startMs,
      endMs,
      waitMin: null,
      processMin: null,
      startEventId,
      endEventId,
      flags,
    });
  }

  // Deterministically sort activities
  activities.sort(compareActivityInstances);

  return activities;
}

/**
 * Calculates timings (processing, waiting, elapsed, longest wait) for a case.
 */
export function calculateCaseTiming(
  caseInput: CaseInput,
  rawActivities: readonly Activity[],
  allEventIds: readonly string[],
  options?: ReconstructionOptions
): CaseResult {
  // Deep clone activities to guarantee immutability
  const activities: Activity[] = rawActivities.map((act) => ({
    ...act,
    flags: [...act.flags],
  }));

  const caseFlags: string[] = [];
  const evidenceIds = Array.from(new Set(allEventIds)).sort();

  // Flag unknown opening timestamp
  if (caseInput.openedAtMs === null) {
    caseFlags.push('UNKNOWN_OPENING_TIME');
  }

  // Flag incomplete case
  if (caseInput.status === 'In progress') {
    caseFlags.push('INCOMPLETE');
  }

  // Count activity names to detect repeats
  const activityCounts = new Map<string, number>();
  for (const act of activities) {
    activityCounts.set(act.name, (activityCounts.get(act.name) ?? 0) + 1);
  }

  let hasRepeats = false;
  for (const act of activities) {
    if ((activityCounts.get(act.name) ?? 0) > 1) {
      hasRepeats = true;
      if (!act.flags.includes('REPEATED_ACTIVITY')) {
        act.flags.push('REPEATED_ACTIVITY');
      }
    }
  }
  if (hasRepeats) {
    caseFlags.push('REPEATED_ACTIVITY');
  }

  let prevCompletionMs: number | null = caseInput.openedAtMs;
  let hasOverlap = false;
  let hasNegativeProcessing = false;
  let hasNegativeWaiting = false;
  let hasEvidenceGap = false;

  // Track active intervals to detect any concurrency/overlap
  // An interval is [startMs, endMs]
  const completedIntervals: Array<{ key: string; endMs: number }> = [];

  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];

    // Check evidence gaps on individual activity
    if (
      act.flags.includes('MISSING_START') ||
      act.flags.includes('MISSING_COMPLETE') ||
      act.flags.includes('CONFLICTING_LIFECYCLE') ||
      act.flags.includes('ACTIVITY_MISMATCH')
    ) {
      hasEvidenceGap = true;
    }

    // 1. Calculate Waiting Minutes
    // For the first activity, use case.openedAtMs as previous timestamp.
    // For subsequent activities, use previous step's endMs.
    // If a required timestamp is missing, return null.
    // If previous completion is unknown, subsequent waiting is unknown.
    if (i === 0) {
      if (caseInput.openedAtMs === null || act.startMs === null) {
        act.waitMin = null;
      } else {
        const waitMs = act.startMs - caseInput.openedAtMs;
        act.waitMin = waitMs / 60000;
        if (waitMs < 0) {
          hasNegativeWaiting = true;
          hasOverlap = true;
          if (!act.flags.includes('NEGATIVE_WAITING')) {
            act.flags.push('NEGATIVE_WAITING');
          }
          if (!act.flags.includes('OVERLAP')) {
            act.flags.push('OVERLAP');
          }
        }
      }
    } else {
      if (prevCompletionMs === null || act.startMs === null) {
        act.waitMin = null;
      } else {
        const waitMs = act.startMs - prevCompletionMs;
        act.waitMin = waitMs / 60000;
        if (waitMs < 0) {
          hasNegativeWaiting = true;
          hasOverlap = true;
          if (!act.flags.includes('NEGATIVE_WAITING')) {
            act.flags.push('NEGATIVE_WAITING');
          }
          if (!act.flags.includes('OVERLAP')) {
            act.flags.push('OVERLAP');
          }
        }
      }
    }

    // Check general overlap across all prior concurrent intervals
    if (act.startMs !== null) {
      for (const prior of completedIntervals) {
        if (prior.endMs > act.startMs) {
          hasOverlap = true;
          if (!act.flags.includes('OVERLAP')) {
            act.flags.push('OVERLAP');
          }
        }
      }
    }

    // 2. Calculate Processing Minutes
    if (act.startMs === null || act.endMs === null) {
      act.processMin = null;
    } else {
      const procMs = act.endMs - act.startMs;
      act.processMin = procMs / 60000;
      if (procMs < 0) {
        hasNegativeProcessing = true;
        if (!act.flags.includes('NEGATIVE_PROCESSING')) {
          act.flags.push('NEGATIVE_PROCESSING');
        }
      }
    }

    // Update previous completion for sequential queue calculation
    // If step.endMs is null, prevCompletionMs becomes null so subsequent waiting is unknown
    prevCompletionMs = act.endMs;

    if (act.endMs !== null) {
      completedIntervals.push({ key: act.key, endMs: act.endMs });
    }
  }

  if (hasNegativeProcessing) {
    caseFlags.push('NEGATIVE_PROCESSING');
  }
  if (hasNegativeWaiting) {
    caseFlags.push('NEGATIVE_WAITING');
  }
  if (hasOverlap) {
    caseFlags.push('OVERLAP');
  }
  if (hasEvidenceGap || caseInput.openedAtMs === null) {
    caseFlags.push('EVIDENCE_GAP');
  }

  // Paths
  const path = activities.map((a) => a.name);
  const completedPath = activities.filter(isValidCompletedInstance).map((a) => a.name);

  // Longest Wait
  // Maximum valid nonnegative waiting interval.
  // Ties resolve to the earliest ordered activity.
  let longestWait: {
    activity: string;
    stepKey: string;
    minutes: number;
    eventIds: string[];
  } | null = null;

  let maxWait = -1;

  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];
    if (act.waitMin !== null && !Number.isNaN(act.waitMin) && act.waitMin >= 0) {
      if (longestWait === null || act.waitMin > maxWait) {
        maxWait = act.waitMin;
        const sourceIds: string[] = [];
        if (i > 0 && activities[i - 1].endEventId) {
          sourceIds.push(activities[i - 1].endEventId!);
        }
        if (act.startEventId) {
          sourceIds.push(act.startEventId);
        }
        if (sourceIds.length === 0 && act.endEventId) {
          sourceIds.push(act.endEventId);
        }

        longestWait = {
          activity: act.name,
          stepKey: act.key,
          minutes: act.waitMin,
          eventIds: sourceIds,
        };
      }
    }
  }

  // Elapsed Calculation
  // Elapsed minutes: (last valid completion timestamp - case opening timestamp) / 60000
  const validCompletions = activities
    .filter(isValidCompletedInstance)
    .map((a) => a.endMs as number);

  let elapsedMin: number | null = null;
  let elapsedKind: 'final' | 'observed' | 'unknown' = 'unknown';

  if (caseInput.openedAtMs !== null && validCompletions.length > 0) {
    const maxCompletionMs = Math.max(...validCompletions);
    elapsedMin = (maxCompletionMs - caseInput.openedAtMs) / 60000;

    // Distinguish final vs observed vs unknown
    // final: completed case with sufficient endpoint evidence
    // observed: incomplete case with measurable elapsed observation
    // unknown: insufficient evidence for elapsed duration
    if (caseInput.status === 'Completed') {
      const lastActivity = activities.length > 0 ? activities[activities.length - 1] : null;
      const endpointValid = lastActivity !== null && isValidCompletedInstance(lastActivity);
      const hasCorruptLifecycle = hasEvidenceGap || hasNegativeProcessing;

      if (endpointValid && !hasCorruptLifecycle) {
        elapsedKind = 'final';
      } else {
        elapsedKind = 'observed';
      }
    } else {
      elapsedKind = 'observed';
    }
  } else {
    elapsedMin = null;
    elapsedKind = 'unknown';
  }

  // Determine overall Data Quality
  // 'complete' | 'partial' | 'invalid'
  let dataQuality: 'complete' | 'partial' | 'invalid' = 'complete';

  if (hasNegativeProcessing || activities.some((a) => a.flags.includes('ACTIVITY_MISMATCH'))) {
    dataQuality = 'invalid';
  } else if (
    caseInput.openedAtMs === null ||
    caseInput.status !== 'Completed' ||
    hasEvidenceGap ||
    hasOverlap ||
    hasNegativeWaiting ||
    activities.length === 0 ||
    activities.some((a) => !isValidCompletedInstance(a))
  ) {
    dataQuality = 'partial';
  }

  return {
    caseId: caseInput.caseId,
    path,
    completedPath,
    activities,
    status: caseInput.status,
    elapsedMin,
    elapsedKind,
    longestWait,
    route: options?.defaultRoute ?? '',
    flags: Array.from(new Set(caseFlags)).sort(),
    evidenceIds,
    dataQuality,
  };
}

/**
 * Reconstructs a single case from CaseInput and its events.
 */
export function reconstructCase(
  caseInput: CaseInput,
  events: readonly Event[],
  options?: ReconstructionOptions
): CaseResult {
  const activities = pairLifecycleEvents(events);
  const eventIds = events.map((e) => e.eventId);
  return calculateCaseTiming(caseInput, activities, eventIds, options);
}

/**
 * Reconstructs all cases from normalized events and case input metadata.
 * Time complexity: O(E log E) due to deterministic event and activity sorting.
 * Space complexity: O(E) for grouping and activity storage.
 * Guarantee input immutability: inputs are never mutated.
 */
export function reconstructLifecycle(
  cases: readonly CaseInput[],
  events: readonly Event[],
  options?: ReconstructionOptions
): CaseResult[] {
  // Index events by caseId in O(E)
  const eventsByCase = new Map<string, Event[]>();
  for (const ev of events) {
    let list = eventsByCase.get(ev.caseId);
    if (!list) {
      list = [];
      eventsByCase.set(ev.caseId, list);
    }
    list.push(ev);
  }

  const caseMap = new Map<string, CaseInput>();
  for (const c of cases) {
    caseMap.set(c.caseId, c);
  }

  const results: CaseResult[] = [];

  // Reconstruct each case in the case inputs
  for (const c of cases) {
    const caseEvents = eventsByCase.get(c.caseId) ?? [];
    results.push(reconstructCase(c, caseEvents, options));
  }

  // If there are orphan events whose case is not in cases, reconstruct them as Unknown status
  for (const [caseId, caseEvents] of eventsByCase.entries()) {
    if (!caseMap.has(caseId)) {
      const syntheticInput: CaseInput = {
        caseId,
        openedAtMs: null,
        status: 'Unknown',
        routeAuthorization: 'Unknown',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Unknown',
        site: 'Unknown',
      };
      results.push(reconstructCase(syntheticInput, caseEvents, options));
    }
  }

  return results;
}

// Re-export reconstructCases as alias for convenience
export const reconstructCases = reconstructLifecycle;
