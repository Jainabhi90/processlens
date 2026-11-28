import type { Activity, CaseResult, CaseInput, ConformanceResult, SOPStep } from '../../contracts';
import { complianceGuard } from '../../core/compliance';
import type {
  SimulationRequest,
  SimulationResult as CanonicalSimulationResult,
  SimulationMetrics,
  Statistics,
} from '../../contracts/handoff';

export interface ReduceWaitIntervention {
  activity: string;
  fraction: number;
}

export interface SimulationCaseResult {
  caseId: string;
  eligible: boolean;
  reason: string | null;
  baselineElapsedMin: number | null;
  projectedElapsedMin: number | null;
  baselineWaitMin: number | null;
  projectedWaitMin: number | null;
  waitSavedMin: number | null;
  evidenceIds: string[];
}

export interface SimulationResult {
  intervention: ReduceWaitIntervention;
  eligibleCaseCount: number;
  rejectedCaseCount: number;
  baselineTotalWaitMin: number | null;
  projectedTotalWaitMin: number | null;
  waitSavedMin: number | null;
  cases: SimulationCaseResult[];
  rejectedCases: Array<{
    caseId: string;
    reason: string;
    evidenceIds: string[];
  }>;
  assumptions: string[];
  limitations: string[];
}

export function validateReduceWaitIntervention(intervention: ReduceWaitIntervention): string | null {
  if (!intervention.activity || !intervention.activity.trim()) {
    return 'Activity is required.';
  }
  if (!Number.isFinite(intervention.fraction) || intervention.fraction < 0 || intervention.fraction > 1) {
    return 'Fraction must be a finite number between 0 and 1.';
  }
  return null;
}

export function evaluateSimulationEligibility(
  c: CaseResult,
  targetActivityOrConf?: string | ConformanceResult,
  maybeConf?: ConformanceResult
): { eligible: boolean; reason: string | null } {
  const targetActivity = typeof targetActivityOrConf === 'string' ? targetActivityOrConf : undefined;
  const conf = typeof targetActivityOrConf === 'object' && targetActivityOrConf !== null ? targetActivityOrConf : maybeConf;

  // C13: Check canonical conformance if provided
  if (conf && !complianceGuard.isSafeConforming(conf)) {
    return {
      eligible: false,
      reason: `Canonical conformance violation or non-conforming verdict: "${conf.verdict}".`,
    };
  }

  // 1. Data quality and status validation
  if (c.dataQuality !== 'complete') {
    return {
      eligible: false,
      reason: `Ineligible data quality: "${c.dataQuality}". Simulation requires complete data quality.`,
    };
  }

  // Reject unknown, null, NaN or non-finite elapsed duration (C14)
  if (c.elapsedMin === null || !Number.isFinite(c.elapsedMin) || c.elapsedKind === 'unknown') {
    return {
      eligible: false,
      reason: 'Case elapsed duration is null, unknown or non-finite.',
    };
  }

  // Reject negative process or wait durations (C15)
  if (c.activities && c.activities.length > 0) {
    for (const act of c.activities) {
      if (typeof act.processMin === 'number' && act.processMin < 0) {
        return {
          eligible: false,
          reason: `Negative process duration for activity "${act.name}".`,
        };
      }
      if (typeof act.waitMin === 'number' && act.waitMin < 0) {
        return {
          eligible: false,
          reason: `Negative wait duration for activity "${act.name}".`,
        };
      }
    }
  }

  // 2. Reject unsafe flags
  const unsafeFlags = [
    'OVERLAP',
    'TIMING_GAP',
    'UNSAFE_TIMING',
    'MANDATORY_ORDER_GAP',
    'EVIDENCE_GAP',
    'MISSING_MANDATORY',
    'REQUIRED_STEP_GAP',
    'ORDER_DEVIATION',
    'UNAUTHORIZED_ALTERNATIVE',
    'UNKNOWN_ROUTE',
    'NOVEL',
    'AMBIGUOUS',
  ];
  for (const flag of unsafeFlags) {
    if (c.flags.includes(flag)) {
      return {
        eligible: false,
        reason: `Case flagged with control/timing violation: ${flag}.`,
      };
    }
  }

  // 3. Reject sequential activity timing overlaps (prev.endMs > curr.startMs)
  if (c.activities && c.activities.length > 1) {
    for (let i = 1; i < c.activities.length; i++) {
      const prev = c.activities[i - 1];
      const curr = c.activities[i];
      if (typeof prev.endMs === 'number' && typeof curr.startMs === 'number') {
        if (prev.endMs > curr.startMs) {
          return {
            eligible: false,
            reason: `Unsafe overlapping activity timestamps between "${prev.name}" and "${curr.name}".`,
          };
        }
      }
    }
  }

  // 4. Target activity wait availability
  if (targetActivity) {
    const matchingWaits = validWaits(c, targetActivity);
    if (matchingWaits.length === 0) {
      return {
        eligible: false,
        reason: 'No valid eligible wait for selected activity.',
      };
    }
  }

  return { eligible: true, reason: null };
}

function validWaits(c: CaseResult, activity: string): Activity[] {
  return c.activities.filter(
    (a) =>
      a.name === activity &&
      typeof a.waitMin === 'number' &&
      Number.isFinite(a.waitMin) &&
      a.waitMin >= 0
  );
}

function totalWait(c: CaseResult): number | null {
  const waits = c.activities
    .map((a) => a.waitMin)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return waits.length ? waits.reduce((sum, value) => sum + value, 0) : null;
}

function projectedElapsed(c: CaseResult, activity: string, fraction: number): number | null {
  if (c.elapsedMin === null || c.elapsedKind === 'unknown' || !Number.isFinite(c.elapsedMin)) {
    return null;
  }
  if (fraction === 0) {
    return c.elapsedMin;
  }
  const reductions = validWaits(c, activity).reduce(
    (sum, a) => sum + (a.waitMin as number) * fraction,
    0
  );
  return Math.max(0, c.elapsedMin - reductions);
}

export function simulateReduceWait(
  cases: CaseResult[],
  intervention: ReduceWaitIntervention
): SimulationResult {
  const validationError = validateReduceWaitIntervention(intervention);
  if (validationError) {
    throw new Error(validationError);
  }

  const results: SimulationCaseResult[] = [];
  const rejectedCases: Array<{ caseId: string; reason: string; evidenceIds: string[] }> = [];

  for (const rawCase of cases) {
    // Deep defensive clone to guarantee source snapshot immutability
    const c: CaseResult = JSON.parse(JSON.stringify(rawCase));

    const eligibility = evaluateSimulationEligibility(c, intervention.activity);
    const baselineWait = totalWait(c);

    if (!eligibility.eligible) {
      const reason = eligibility.reason ?? 'Ineligible case evidence or timing.';
      results.push({
        caseId: c.caseId,
        eligible: false,
        reason,
        baselineElapsedMin: c.elapsedMin,
        projectedElapsedMin: c.elapsedMin,
        baselineWaitMin: baselineWait,
        projectedWaitMin: baselineWait,
        waitSavedMin: 0,
        evidenceIds: [...c.evidenceIds],
      });
      rejectedCases.push({
        caseId: c.caseId,
        reason,
        evidenceIds: [...c.evidenceIds],
      });
      continue;
    }

    if (intervention.fraction === 0) {
      results.push({
        caseId: c.caseId,
        eligible: true,
        reason: null,
        baselineElapsedMin: c.elapsedMin,
        projectedElapsedMin: c.elapsedMin,
        baselineWaitMin: baselineWait,
        projectedWaitMin: baselineWait,
        waitSavedMin: 0,
        evidenceIds: [...c.evidenceIds],
      });
      continue;
    }

    const matchingWaits = validWaits(c, intervention.activity);
    const saved = matchingWaits.reduce(
      (sum, a) => sum + (a.waitMin as number) * intervention.fraction,
      0
    );
    const projectedElapsedVal = projectedElapsed(c, intervention.activity, intervention.fraction);
    const projectedWaitVal = baselineWait === null ? null : Math.max(0, baselineWait - saved);

    results.push({
      caseId: c.caseId,
      eligible: true,
      reason: null,
      baselineElapsedMin: c.elapsedMin,
      projectedElapsedMin: projectedElapsedVal,
      baselineWaitMin: baselineWait,
      projectedWaitMin: projectedWaitVal,
      waitSavedMin: saved,
      evidenceIds: [...c.evidenceIds],
    });
  }

  const eligibleResults = results.filter((r) => r.eligible);
  const sum = (values: (number | null)[]) => {
    const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return valid.length ? valid.reduce((a, b) => a + b, 0) : null;
  };

  const baselineTotalWaitMin = sum(eligibleResults.map((r) => r.baselineWaitMin));
  const projectedTotalWaitMin = sum(eligibleResults.map((r) => r.projectedWaitMin));

  return {
    intervention: { ...intervention },
    eligibleCaseCount: eligibleResults.length,
    rejectedCaseCount: results.length - eligibleResults.length,
    baselineTotalWaitMin,
    projectedTotalWaitMin,
    waitSavedMin:
      baselineTotalWaitMin === null || projectedTotalWaitMin === null
        ? null
        : baselineTotalWaitMin - projectedTotalWaitMin,
    cases: results,
    rejectedCases,
    assumptions: [
      'Only valid non-negative waits for the selected activity are reduced.',
      'Source cases and persisted snapshots are never mutated.',
      'Projected elapsed time is a mathematical queue-time projection, not a financial or causal guarantee.',
      'Overlapping timing, incomplete evidence, and missing mandatory controls are strictly rejected.',
    ],
    limitations: [
      'Projection assumes downstream steps are not starved or shifted by queue reduction.',
      'Human worker capacity and concurrent processing constraints are not modeled.',
    ],
  };
}

function computeHandoffStatistics(values: number[]): Statistics {
  if (values.length === 0) {
    return {
      count: 0,
      mean: null,
      median: null,
      p90: null,
      max: null,
      sum: null,
      excludedCount: 0,
    };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const count = sorted.length;
  const mean = Math.round((sum / count) * 100) / 100;
  const max = sorted[sorted.length - 1];

  const percentile = (p: number) => {
    if (sorted.length === 1) return sorted[0];
    const index = (p / 100) * (sorted.length - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    const weight = index - lower;
    return sorted[lower] * (1 - weight) + sorted[upper] * weight;
  };

  const median = Math.round(percentile(50) * 100) / 100;
  const p90 = Math.round(percentile(90) * 100) / 100;

  return {
    count,
    mean,
    median,
    p90,
    max,
    sum: Math.round(sum * 100) / 100,
    excludedCount: 0,
  };
}

/**
 * Executes multi-intervention simulation matching canonical handoff contract.
 */
export function simulateInterventions(
  cases: CaseResult[],
  request: {
    interventions: SimulationRequest['interventions'];
    seed?: number;
    filter?: SimulationRequest['filter'];
  }
): CanonicalSimulationResult {
  // Deep clone to guarantee source snapshot immutability
  const workingCases: CaseResult[] = JSON.parse(JSON.stringify(cases));

  // Compute baseline metrics
  const baselineQueueMin = workingCases
    .map((c) => totalWait(c))
    .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
    .reduce((sum, w) => sum + w, 0);

  const baselineElapsedValues = workingCases
    .map((c) => c.elapsedMin)
    .filter((e): e is number => typeof e === 'number' && Number.isFinite(e));

  const baselineStats = computeHandoffStatistics(baselineElapsedValues);

  const baseline: SimulationMetrics = {
    sampleSize: baselineElapsedValues.length,
    elapsed: baselineStats,
    totalQueueMin: baselineElapsedValues.length > 0 ? Math.round(baselineQueueMin * 100) / 100 : null,
  };

  const affectedCaseIdSet = new Set<string>();
  const rejectedCaseIdSet = new Set<string>();

  // Validate interventions (C16)
  for (const intervention of request.interventions) {
    if (intervention.kind !== 'reduceWait') {
      throw new Error(`Unsupported intervention kind: "${intervention.kind}". Only "reduceWait" is currently supported.`);
    }
  }

  // Apply interventions
  for (const intervention of request.interventions) {
    if (intervention.kind === 'reduceWait' && intervention.activity) {
      for (const c of workingCases) {
        if (intervention.eligibleCaseIds && !intervention.eligibleCaseIds.includes(c.caseId)) {
          continue;
        }

        const eligibility = evaluateSimulationEligibility(c, intervention.activity);
        if (!eligibility.eligible) {
          rejectedCaseIdSet.add(c.caseId);
          continue;
        }

        if (intervention.fraction === 0) {
          continue;
        }

        let savedForCase = 0;
        for (const act of c.activities) {
          if (act.name === intervention.activity && typeof act.waitMin === 'number' && act.waitMin >= 0) {
            const reduction = act.waitMin * intervention.fraction;
            act.waitMin = Math.max(0, act.waitMin - reduction);
            savedForCase += reduction;
          }
        }

        if (savedForCase > 0) {
          affectedCaseIdSet.add(c.caseId);
          if (typeof c.elapsedMin === 'number' && Number.isFinite(c.elapsedMin)) {
            c.elapsedMin = Math.max(0, c.elapsedMin - savedForCase);
          }
        }
      }
    }
  }

  // Compute projected metrics
  const projectedQueueMin = workingCases
    .map((c) => totalWait(c))
    .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
    .reduce((sum, w) => sum + w, 0);

  const projectedElapsedValues = workingCases
    .map((c) => c.elapsedMin)
    .filter((e): e is number => typeof e === 'number' && Number.isFinite(e));

  const projectedStats = computeHandoffStatistics(projectedElapsedValues);

  const projected: SimulationMetrics = {
    sampleSize: projectedElapsedValues.length,
    elapsed: projectedStats,
    totalQueueMin: projectedElapsedValues.length > 0 ? Math.round(projectedQueueMin * 100) / 100 : null,
  };

  // C12: Delta is strictly projected minus baseline
  const deltaMedian =
    baseline.elapsed.median !== null && projected.elapsed.median !== null
      ? Math.round((projected.elapsed.median - baseline.elapsed.median) * 100) / 100
      : null;

  const deltaMean =
    baseline.elapsed.mean !== null && projected.elapsed.mean !== null
      ? Math.round((projected.elapsed.mean - baseline.elapsed.mean) * 100) / 100
      : null;

  const deltaQueue =
    baseline.totalQueueMin !== null && projected.totalQueueMin !== null
      ? Math.round((projected.totalQueueMin - baseline.totalQueueMin) * 100) / 100
      : null;

  return {
    baseline,
    projected,
    affectedCaseIds: Array.from(affectedCaseIdSet),
    rejectedCaseIds: Array.from(rejectedCaseIdSet),
    assumptions: [
      'Mathematical queue reduction applied per eligible activity instance.',
      'Source case data and persistent storage remain strictly immutable.',
      'Cases with evidence gaps, timing overlaps, or missing mandatory controls are excluded from projection.',
    ],
    limitations: [
      'Queue reduction is purely mathematical sensitivity analysis; not a causal or operational guarantee.',
      'Assumes independent activity steps without downstream worker starvation or bottleneck shifting.',
    ],
    delta: {
      medianElapsedMin: deltaMedian,
      meanElapsedMin: deltaMean,
      queueMin: deltaQueue,
    },
  };
}

export const isCaseEligibleForSimulation = evaluateSimulationEligibility;

export function executeSimulation(
  cases: CaseResult[],
  request: SimulationRequest,
  _inputs?: CaseInput[],
  _sop?: SOPStep[],
  _confs?: ConformanceResult[]
): CanonicalSimulationResult {
  return simulateInterventions(cases, request);
}

