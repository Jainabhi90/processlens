import type { Activity, CaseInput, CaseResult, ConformanceResult, SOPStep } from '../../contracts';
import type {
  SimulationRequest,
  SimulationResult as CanonicalSimulationResult,
  Statistics,
} from '../../contracts/handoff';
import { complianceGuard } from '../../core/compliance';
import { calculateDurationStats } from '../analytics';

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

/**
 * Checks whether a case is strictly eligible for simulation intervention.
 * Enforces canonical compliance and data-quality guardrails:
 * - Reject non-completed or unknown status cases (status !== 'Completed' or elapsedKind !== 'final')
 * - Reject null, NaN, or non-finite elapsedMin (C14)
 * - Reject negative processMin or negative waitMin (C15)
 * - Reject inverted startMs/endMs
 * - Reject sequential activity timing overlaps (prev.endMs > curr.startMs) or OVERLAP flag (C15)
 * - Reject mandatory control gaps (MISSING_MANDATORY, MANDATORY_ORDER_GAP)
 * - Reject unauthorized alternative routes or unknown/ambiguous routes
 * - Reject unreliable evidence (EVIDENCE_GAP, empty evidenceIds, partial dataQuality)
 * - Reject non-conforming canonical ConformanceResult (C13: verdict review/control-gap, flags REQUIRED_STEP_GAP, etc.)
 */
export function isCaseEligibleForSimulation(
  c: CaseResult,
  conformance?: ConformanceResult,
  targetActivity?: string
): { eligible: boolean; reason: string | null } {
  // 1. Completion & status check
  if (c.status !== 'Completed' || c.elapsedKind !== 'final') {
    return {
      eligible: false,
      reason: 'Incomplete or in-progress case; simulation requires verified completion.',
    };
  }

  // 2. Elapsed duration check (C14: null/NaN/non-finite rejection)
  if (c.elapsedMin === null || c.elapsedMin === undefined || !Number.isFinite(c.elapsedMin) || Number.isNaN(c.elapsedMin)) {
    return {
      eligible: false,
      reason: 'Case elapsed duration is null, NaN, or non-finite.',
    };
  }

  // 3. Data quality check
  if (c.dataQuality !== 'complete') {
    return {
      eligible: false,
      reason: `Ineligible data quality: "${c.dataQuality}". Simulation requires complete data quality.`,
    };
  }

  // 4. Evidence gap check
  if (!c.evidenceIds || c.evidenceIds.length === 0 || c.flags.includes('EVIDENCE_GAP')) {
    return {
      eligible: false,
      reason: 'Case has unverified or missing evidence (EVIDENCE_GAP).',
    };
  }

  // 5. Overlap flag check
  if (c.flags.includes('OVERLAP')) {
    return {
      eligible: false,
      reason: 'Case contains overlapping workflow activities (OVERLAP).',
    };
  }

  // 6. Activity-level interval and timing checks (C15: negative wait/process and physical overlap)
  if (c.activities && c.activities.length > 0) {
    for (let i = 0; i < c.activities.length; i++) {
      const act = c.activities[i];
      if (act.flags && act.flags.includes('OVERLAP')) {
        return {
          eligible: false,
          reason: 'Case contains activity with concurrency overlap.',
        };
      }
      if (typeof act.processMin === 'number' && (act.processMin < 0 || !Number.isFinite(act.processMin))) {
        return {
          eligible: false,
          reason: `Activity "${act.name}" has invalid or negative processing time (${act.processMin}).`,
        };
      }
      if (typeof act.waitMin === 'number' && (act.waitMin < 0 || !Number.isFinite(act.waitMin))) {
        return {
          eligible: false,
          reason: `Activity "${act.name}" has invalid or negative waiting time (${act.waitMin}).`,
        };
      }
      if (act.startMs != null && act.endMs != null && act.endMs < act.startMs) {
        return {
          eligible: false,
          reason: `Activity "${act.name}" has inverted start/end timestamps.`,
        };
      }
      if (i > 0) {
        const prev = c.activities[i - 1];
        if (prev.endMs != null && act.startMs != null && act.startMs < prev.endMs) {
          return {
            eligible: false,
            reason: `Unsafe overlapping activity timestamps between "${prev.name}" and "${act.name}".`,
          };
        }
      }
    }
  }

  // 7. Route & compliance flags on case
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

  if (
    c.route.toLowerCase() === 'unknown' ||
    c.route.startsWith('Ambiguous') ||
    c.flags.includes('UNKNOWN_ROUTE')
  ) {
    return {
      eligible: false,
      reason: 'Case follows an unknown or ambiguous route.',
    };
  }

  // 8. Canonical ConformanceResult check if provided (C13)
  if (conformance) {
    if (!complianceGuard.isSafeConforming(conformance)) {
      return {
        eligible: false,
        reason: `Canonical conformance check failed: verdict "${conformance.verdict}", flags: [${conformance.flags.join(', ')}].`,
      };
    }
    if (complianceGuard.hasMandatoryControlGap(conformance)) {
      return {
        eligible: false,
        reason: 'Case conformance evaluated to mandatory control gap.',
      };
    }
    if (complianceGuard.isUnauthorizedAlternative(conformance)) {
      return {
        eligible: false,
        reason: 'Case conformance evaluated to unauthorized alternative.',
      };
    }
    if (complianceGuard.hasUnreliableEvidence(conformance)) {
      return {
        eligible: false,
        reason: 'Case conformance has unreliable evidence.',
      };
    }
    if (complianceGuard.isUnknownEligibility(conformance)) {
      return {
        eligible: false,
        reason: 'Case conformance has unknown eligibility.',
      };
    }
  }

  // 9. Target activity wait availability check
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

// Backward compatibility alias for existing callers
export const evaluateSimulationEligibility = isCaseEligibleForSimulation;

function validWaits(c: CaseResult, activity: string): Activity[] {
  return (c.activities || []).filter(
    (a) =>
      a.name === activity &&
      typeof a.waitMin === 'number' &&
      Number.isFinite(a.waitMin) &&
      a.waitMin >= 0 &&
      (!a.flags || !a.flags.includes('OVERLAP'))
  );
}

function totalWait(c: CaseResult): number | null {
  const waits = (c.activities || [])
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

/**
 * Backward-compatible helper for single-intervention simulation.
 */
export function simulateReduceWait(
  cases: CaseResult[],
  intervention: ReduceWaitIntervention,
  conformanceResults: ConformanceResult[] = []
): SimulationResult {
  const validationError = validateReduceWaitIntervention(intervention);
  if (validationError) {
    throw new Error(validationError);
  }

  const confMap = new Map(conformanceResults.map((cr) => [cr.caseId, cr]));
  const results: SimulationCaseResult[] = [];
  const rejectedCases: Array<{ caseId: string; reason: string; evidenceIds: string[] }> = [];

  for (const rawCase of cases) {
    // Deep defensive clone to guarantee source snapshot immutability
    const c: CaseResult = JSON.parse(JSON.stringify(rawCase));

    const eligibility = isCaseEligibleForSimulation(c, confMap.get(c.caseId), intervention.activity);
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

/**
 * Executes a full canonical SimulationRequest adhering to Chapter 23 / 24 contract.
 * Revalidates compliance, guarantees source immutability, and returns before/after comparisons.
 *
 * C12: Delta is strictly (projected - baseline) with full numeric precision.
 * C16: Unsupported intervention kinds (e.g. reduceRework) explicitly throw Error.
 */
export function executeSimulation(
  cases: CaseResult[],
  request: SimulationRequest,
  /* eslint-disable @typescript-eslint/no-unused-vars */
  _caseInputs: CaseInput[] = [],
  _sopSteps: SOPStep[] = [],
  /* eslint-enable @typescript-eslint/no-unused-vars */
  conformanceResults: ConformanceResult[] = []
): CanonicalSimulationResult {
  // Validate interventions (C16: explicit rejection of unsupported kinds)
  for (const intervention of request.interventions) {
    if (intervention.kind !== 'reduceWait') {
      throw new Error(`Unsupported intervention kind: "${intervention.kind}". Only "reduceWait" is currently supported.`);
    }
    if (!intervention.activity || !intervention.activity.trim()) {
      throw new Error('reduceWait requires a valid non-empty activity.');
    }
    if (!Number.isFinite(intervention.fraction) || intervention.fraction < 0 || intervention.fraction > 1) {
      throw new Error('Intervention fraction must be a finite number between 0 and 1.');
    }
  }

  const confMap = new Map(conformanceResults.map((cr) => [cr.caseId, cr]));
  const affectedCaseIdSet = new Set<string>();
  const rejectedCaseIdSet = new Set<string>();

  // Deep clone cases so original input remains strictly immutable
  const workingCases: CaseResult[] = JSON.parse(JSON.stringify(cases));

  // Determine initial case-level eligibility (C13, C14, C15)
  const eligibleCases: CaseResult[] = [];
  for (const c of workingCases) {
    const eligibility = isCaseEligibleForSimulation(c, confMap.get(c.caseId));
    if (eligibility.eligible) {
      eligibleCases.push(c);
    } else {
      rejectedCaseIdSet.add(c.caseId);
    }
  }

  // Pre-calculate baseline metrics across eligible population
  const baselineElapsedList = eligibleCases.map((c) => c.elapsedMin);
  const baselineWaitList = eligibleCases.map((c) => totalWait(c));

  // Sequentially apply interventions to eligible cases
  for (const intervention of request.interventions) {
    if (intervention.kind === 'reduceWait' && intervention.activity) {
      const activity = intervention.activity;
      const fraction = intervention.fraction;
      const targetedSet = intervention.eligibleCaseIds ? new Set(intervention.eligibleCaseIds) : null;

      for (const c of eligibleCases) {
        if (targetedSet && !targetedSet.has(c.caseId)) {
          continue;
        }

        const waits = validWaits(c, activity);
        if (waits.length > 0 && fraction > 0) {
          affectedCaseIdSet.add(c.caseId);

          let reductionTotal = 0;
          for (const a of waits) {
            const currentWait = a.waitMin ?? 0;
            const reduction = currentWait * fraction;
            a.waitMin = Math.max(0, currentWait - reduction);
            reductionTotal += reduction;
          }

          if (c.elapsedMin != null && Number.isFinite(c.elapsedMin)) {
            c.elapsedMin = Math.max(0, c.elapsedMin - reductionTotal);
          }
        }
      }
    }
  }

  // Projected metrics across the exact same eligible cohort
  const projectedElapsedList = eligibleCases.map((c) => c.elapsedMin);
  const projectedWaitList = eligibleCases.map((c) => totalWait(c));

  const baselineElapsedStats = calculateDurationStats(baselineElapsedList);
  const baselineWaitStats = calculateDurationStats(baselineWaitList);

  const projectedElapsedStats = calculateDurationStats(projectedElapsedList);
  const projectedWaitStats = calculateDurationStats(projectedWaitList);

  const toContractStats = (s: ReturnType<typeof calculateDurationStats>): Statistics => ({
    count: s.count,
    mean: s.mean,
    median: s.median,
    p90: s.p90,
    max: s.max,
    sum: s.total,
    excludedCount: s.excludedCount,
  });

  // C12: Delta is strictly (projected - baseline) with full numeric precision
  const medianDiff =
    projectedElapsedStats.median !== null && baselineElapsedStats.median !== null
      ? projectedElapsedStats.median - baselineElapsedStats.median
      : null;

  const meanDiff =
    projectedElapsedStats.mean !== null && baselineElapsedStats.mean !== null
      ? projectedElapsedStats.mean - baselineElapsedStats.mean
      : null;

  const queueDiff =
    projectedWaitStats.total !== null && baselineWaitStats.total !== null
      ? projectedWaitStats.total - baselineWaitStats.total
      : null;

  const assumptions = [
    'Only valid non-negative queue waiting intervals for selected activities are reduced.',
    'Processing times and mandatory control steps remain strictly preserved.',
    'Original dataset cases, events and persisted records are never mutated.',
    'Mathematical queue-time projection only; does not constitute a financial, operational or causal guarantee.',
    'Overlapping workflows, missing mandatory controls, unauthorized alternatives, and incomplete evidence are excluded from projection.',
  ];

  const limitations = [
    'Projections do not account for external supplier delays, legal requirements, or staffing limits.',
    'Queue reduction is modeled as independent queue shifts without stochastic queuing network feedback.',
    'Rejected cases require investigation to address compliance and data-quality gaps before simulation.',
  ];

  return {
    baseline: {
      sampleSize: eligibleCases.length,
      elapsed: toContractStats(baselineElapsedStats),
      totalQueueMin: baselineWaitStats.total,
    },
    projected: {
      sampleSize: eligibleCases.length,
      elapsed: toContractStats(projectedElapsedStats),
      totalQueueMin: projectedWaitStats.total,
    },
    affectedCaseIds: Array.from(affectedCaseIdSet).sort(),
    rejectedCaseIds: Array.from(rejectedCaseIdSet).sort(),
    assumptions,
    limitations,
    delta: {
      medianElapsedMin: medianDiff,
      meanElapsedMin: meanDiff,
      queueMin: queueDiff,
    },
  };
}

/**
 * Multi-intervention simulation matching canonical handoff contract.
 * Wraps executeSimulation.
 */
export function simulateInterventions(
  cases: CaseResult[],
  request: {
    interventions: SimulationRequest['interventions'];
    seed?: number;
    filter?: SimulationRequest['filter'];
  },
  caseInputs: CaseInput[] = [],
  sopSteps: SOPStep[] = [],
  conformanceResults: ConformanceResult[] = []
): CanonicalSimulationResult {
  const normalizedRequest: SimulationRequest = {
    interventions: request.interventions,
    seed: request.seed,
    filter: request.filter ?? {},
  };
  return executeSimulation(cases, normalizedRequest, caseInputs, sopSteps, conformanceResults);
}
