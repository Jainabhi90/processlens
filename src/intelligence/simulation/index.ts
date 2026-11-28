import type {
  Activity,
  CaseInput,
  CaseResult,
  ConformanceResult,
  SimulationRequest,
  SimulationResult as CanonicalSimulationResult,
  SOPStep,
  Statistics,
} from '../../contracts';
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
}

export interface SimulationResult {
  intervention: ReduceWaitIntervention;
  eligibleCaseCount: number;
  rejectedCaseCount: number;
  baselineTotalWaitMin: number | null;
  projectedTotalWaitMin: number | null;
  waitSavedMin: number | null;
  cases: SimulationCaseResult[];
  assumptions: string[];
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
  const reductions = validWaits(c, activity).reduce((sum, a) => sum + (a.waitMin as number) * fraction, 0);
  return Math.max(0, c.elapsedMin - reductions);
}

/**
 * Checks whether a case is strictly eligible for simulation intervention.
 * Enforces canonical compliance guardrails:
 * - Reject non-completed or unknown status cases
 * - Reject overlapping workflows (OVERLAP flag or overlapping activity timestamps)
 * - Reject mandatory control gaps (MISSING_MANDATORY, MANDATORY_ORDER_GAP)
 * - Reject unauthorized alternative routes or unknown routes
 * - Reject unreliable evidence (EVIDENCE_GAP, empty evidenceIds, partial dataQuality)
 * - Reject invalid or negative duration ordering
 */
export function isCaseEligibleForSimulation(
  c: CaseResult,
  conformance?: ConformanceResult
): { eligible: boolean; reason: string | null } {
  // Status check
  if (c.status !== 'Completed' || c.elapsedKind !== 'final') {
    return {
      eligible: false,
      reason: 'Incomplete or in-progress case; simulation requires verified completion.',
    };
  }

  // Quality check
  if (c.dataQuality !== 'complete') {
    return {
      eligible: false,
      reason: 'Case evidence is incomplete or partial data quality.',
    };
  }

  // Evidence gap check
  if (!c.evidenceIds || c.evidenceIds.length === 0 || c.flags.includes('EVIDENCE_GAP')) {
    return {
      eligible: false,
      reason: 'Case has unverified or missing evidence (EVIDENCE_GAP).',
    };
  }

  // Overlap check
  if (c.flags.includes('OVERLAP')) {
    return {
      eligible: false,
      reason: 'Case contains overlapping workflow activities (OVERLAP).',
    };
  }

  // Check activity-level overlapping timestamps
  if (c.activities && c.activities.length > 0) {
    for (let i = 0; i < c.activities.length; i++) {
      const act = c.activities[i];
      if (act.flags && act.flags.includes('OVERLAP')) {
        return {
          eligible: false,
          reason: 'Case contains activity with concurrency overlap.',
        };
      }
      if (act.startMs != null && act.endMs != null && act.endMs < act.startMs) {
        return {
          eligible: false,
          reason: 'Activity has inverted start/end timestamps.',
        };
      }
      if (act.waitMin != null && act.waitMin < 0) {
        return {
          eligible: false,
          reason: 'Activity has negative waiting time.',
        };
      }
      if (i > 0) {
        const prev = c.activities[i - 1];
        if (prev.endMs != null && act.startMs != null && act.startMs < prev.endMs) {
          return {
            eligible: false,
            reason: 'Activity starts prior to previous activity completion (concurrency overlap).',
          };
        }
      }
    }
  }

  // Route & compliance check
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

  if (c.flags.includes('UNAUTHORIZED_ALTERNATIVE') || c.flags.some((f) => f.includes('UNAUTHORIZED'))) {
    return {
      eligible: false,
      reason: 'Case follows an unauthorized alternative route.',
    };
  }

  if (c.flags.includes('MISSING_MANDATORY') || c.flags.includes('MANDATORY_ORDER_GAP')) {
    return {
      eligible: false,
      reason: 'Case has mandatory control gaps or mandatory ordering violations.',
    };
  }

  // Canonical ConformanceResult check if passed
  if (conformance) {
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

  return { eligible: true, reason: null };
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
  if (validationError) throw new Error(validationError);

  const confMap = new Map(conformanceResults.map((cr) => [cr.caseId, cr]));

  const results = cases.map((c): SimulationCaseResult => {
    const matchingWaits = validWaits(c, intervention.activity);
    const baselineWait = totalWait(c);

    const eligibility = isCaseEligibleForSimulation(c, confMap.get(c.caseId));
    if (!eligibility.eligible) {
      return {
        caseId: c.caseId,
        eligible: false,
        reason: eligibility.reason,
        baselineElapsedMin: c.elapsedMin,
        projectedElapsedMin: c.elapsedMin,
        baselineWaitMin: baselineWait,
        projectedWaitMin: baselineWait,
        waitSavedMin: 0,
      };
    }

    if (matchingWaits.length === 0) {
      return {
        caseId: c.caseId,
        eligible: false,
        reason: `No valid waiting time observed for activity "${intervention.activity}".`,
        baselineElapsedMin: c.elapsedMin,
        projectedElapsedMin: c.elapsedMin,
        baselineWaitMin: baselineWait,
        projectedWaitMin: baselineWait,
        waitSavedMin: 0,
      };
    }

    const saved = matchingWaits.reduce((sum, a) => sum + (a.waitMin as number) * intervention.fraction, 0);

    return {
      caseId: c.caseId,
      eligible: true,
      reason: null,
      baselineElapsedMin: c.elapsedMin,
      projectedElapsedMin: projectedElapsed(c, intervention.activity, intervention.fraction),
      baselineWaitMin: baselineWait,
      projectedWaitMin: baselineWait === null ? null : Math.max(0, baselineWait - saved),
      waitSavedMin: saved,
    };
  });

  const eligible = results.filter((r) => r.eligible);
  const sum = (values: (number | null)[]) => {
    const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return valid.length ? valid.reduce((a, b) => a + b, 0) : null;
  };
  const baselineTotalWaitMin = sum(eligible.map((r) => r.baselineWaitMin));
  const projectedTotalWaitMin = sum(eligible.map((r) => r.projectedWaitMin));

  return {
    intervention: { ...intervention },
    eligibleCaseCount: eligible.length,
    rejectedCaseCount: results.length - eligible.length,
    baselineTotalWaitMin,
    projectedTotalWaitMin,
    waitSavedMin:
      baselineTotalWaitMin === null || projectedTotalWaitMin === null
        ? null
        : baselineTotalWaitMin - projectedTotalWaitMin,
    cases: results,
    assumptions: [
      'Only valid non-negative waits for the selected activity are reduced.',
      'Source cases and persisted snapshots are never mutated.',
      'Projected elapsed time is a mathematical queue-time projection, not a financial or causal guarantee.',
      'Overlapping workflows, mandatory gaps, unauthorized routes, and incomplete evidence are rejected from the eligible population.',
    ],
  };
}

/**
 * Executes a full canonical SimulationRequest adhering to Chapter 23 / 24 contract.
 * Revalidates compliance, guarantees source immutability, and returns before/after comparisons.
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
  const confMap = new Map(conformanceResults.map((cr) => [cr.caseId, cr]));

  const affectedCaseIdSet = new Set<string>();
  const rejectedCaseIdSet = new Set<string>();

  // Clone cases so original input remains strictly immutable
  const clonedCases: CaseResult[] = structuredClone(cases);

  // Determine initial case-level eligibility
  const eligibleCases: CaseResult[] = [];
  for (const c of clonedCases) {
    const eligibility = isCaseEligibleForSimulation(c, confMap.get(c.caseId));
    if (eligibility.eligible) {
      eligibleCases.push(c);
    } else {
      rejectedCaseIdSet.add(c.caseId);
    }
  }

  // Pre-calculate baseline metrics across the initial eligible population
  const baselineElapsedList = eligibleCases.map((c) => c.elapsedMin);
  const baselineWaitList = eligibleCases.map((c) => totalWait(c));

  // Sequentially apply interventions to eligible cases
  for (const intervention of request.interventions) {
    if (intervention.kind === 'reduceWait') {
      const activity = intervention.activity;
      if (!activity) continue;
      const fraction = intervention.fraction;

      const targetedSet = intervention.eligibleCaseIds
        ? new Set(intervention.eligibleCaseIds)
        : null;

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
    } else if (intervention.kind === 'reduceRework' || intervention.kind === 'substituteRoute') {
      // Reject unsupported or unvalidated removal of mandatory steps
      // Chapter 23: "Reject intervention that introduces control or order gap."
      for (const c of eligibleCases) {
        rejectedCaseIdSet.add(c.caseId);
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

  const medianDiff =
    baselineElapsedStats.median !== null && projectedElapsedStats.median !== null
      ? Math.round((baselineElapsedStats.median - projectedElapsedStats.median) * 1000) / 1000
      : null;

  const meanDiff =
    baselineElapsedStats.mean !== null && projectedElapsedStats.mean !== null
      ? Math.round((baselineElapsedStats.mean - projectedElapsedStats.mean) * 1000) / 1000
      : null;

  const queueDiff =
    baselineWaitStats.total !== null && projectedWaitStats.total !== null
      ? Math.round((baselineWaitStats.total - projectedWaitStats.total) * 1000) / 1000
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
