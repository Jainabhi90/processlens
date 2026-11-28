import type { CaseResult, CaseInput, ConformanceResult, SOPStep } from '../../contracts';
import { selectCaseCohort } from '../../contracts';
import { complianceGuard } from '../../core/compliance';
import { calculateDurationStats, type DurationStats } from '../analytics';

export type RouteClassification =
  | 'standard'
  | 'approved_alternative'
  | 'unauthorized'
  | 'unfamiliar_recurring';

export interface RouteMetrics {
  route: string;
  classification: RouteClassification;
  caseCount: number;
  caseIds: string[];
  evidenceIds: string[];
  elapsed: DurationStats;
  wait: DurationStats;
  complianceStatus: 'compliant' | 'non_compliant' | 'review_required';
  evidenceQuality: 'complete' | 'partial' | 'invalid';
  reasonsExcludedFromComparison: string[];
  isEligibleForComparison: boolean;
}

export interface RouteComparison {
  standardRoute: string;
  alternativeRoute: string;
  cohort: {
    priority: string;
    complexity: string;
  };
  sampleSize: {
    standard: number;
    alternative: number;
  };
  metrics: {
    standardElapsedMedian: number | null;
    standardElapsedMean: number | null;
    standardWaitMedian: number | null;
    standardWaitMean: number | null;
    alternativeElapsedMedian: number | null;
    alternativeElapsedMean: number | null;
    alternativeWaitMedian: number | null;
    alternativeWaitMean: number | null;
  };
  observationalSummary: string;
  caveats: string[];
  sourceCaseIds: {
    standard: string[];
    alternative: string[];
  };
  evidenceIds: string[];
}

export interface OptimizationAnalysisResult {
  totalRoutes: number;
  routes: RouteMetrics[];
  comparisons: RouteComparison[];
  processOwnerReviewItems: {
    route: string;
    caseCount: number;
    caseIds: string[];
    description: string;
  }[];
  excludedRoutes: {
    route: string;
    caseCount: number;
    reasons: string[];
  }[];
}

export const MINIMUM_COHORT_SIZE = 5;

/**
 * Classifies a route based on SOP configuration, case input route authorization, and observed patterns.
 * Strict rules:
 * - Only explicit routeAuthorization = "Approved" authorizes an alternate route.
 * - Do not treat Standard, authorized, expedited, or fasttrack labels as approval.
 * - A distinct alternative route in SOP with routeAuthorization = "Standard" must not be treated as approved.
 */
export function classifyRoute(
  routeName: string,
  sopSteps: SOPStep[],
  caseInputs: CaseInput[],
  caseResults: CaseResult[]
): RouteClassification {
  const sopRoutes = new Set(sopSteps.map((s) => s.route.toLowerCase()));
  const lowerRoute = routeName.toLowerCase();

  // If matches standard route
  if (lowerRoute === 'standard' || lowerRoute === 'default') {
    return 'standard';
  }

  // Find cases for this route
  const caseInputsForRoute = caseInputs.filter((ci) => {
    const matchingResult = caseResults.find((cr) => cr.caseId === ci.caseId);
    return matchingResult && matchingResult.route.toLowerCase() === lowerRoute;
  });

  // Strict rule: Only explicit routeAuthorization = "Approved" authorizes an alternate route.
  // Do not treat "Standard", "authorized", "expedited", or "fasttrack" labels as approval.
  const hasExplicitApproved =
    caseInputsForRoute.length > 0 &&
    caseInputsForRoute.every((ci) => ci.routeAuthorization === 'Approved');

  if (hasExplicitApproved) {
    return 'approved_alternative';
  }

  const isConfiguredInSop = sopRoutes.has(lowerRoute);
  if (isConfiguredInSop) {
    // Configured in SOP as alternative route, but lacks explicit 'Approved' route authorization
    // (e.g. routeAuthorization = "Standard" or missing)
    return 'unauthorized';
  }

  // Check if explicit unauthorized tag exists
  const hasUnauthorizedFlag = caseInputsForRoute.some((ci) => {
    const auth = ci.routeAuthorization ? ci.routeAuthorization.toLowerCase() : '';
    return auth === 'unauthorized' || auth === 'rejected' || auth === 'prohibited';
  });

  if (hasUnauthorizedFlag) {
    return 'unauthorized';
  }

  // If recurring without approval or explicit reject
  return 'unfamiliar_recurring';
}

/**
 * Computes individual route metrics and evaluates comparison eligibility.
 * Strict rules:
 * - Excludes: EVIDENCE_GAP, MANDATORY_ORDER_GAP, MISSING_MANDATORY, UNAUTHORIZED_ALTERNATIVE,
 *   unknown route/evidence, incomplete or non-final cases, partial or invalid evidence,
 *   overlapping/unsafe timing evidence.
 * - Validates mandatory control presence and order using validated completed occurrences.
 * - Does not treat ordinary Required steps as Mandatory controls.
 */
export function evaluateRouteMetrics(
  routeName: string,
  cases: CaseResult[],
  caseInputs: CaseInput[],
  sopSteps: SOPStep[],
  conformanceResults: ConformanceResult[] = []
): RouteMetrics {
  const classification = classifyRoute(routeName, sopSteps, caseInputs, cases);
  const caseInputMap = new Map(caseInputs.map((ci) => [ci.caseId, ci]));
  const conformanceMap = new Map(conformanceResults.map((cr) => [cr.caseId, cr]));
  const caseIds: string[] = [];
  const evidenceIdsSet = new Set<string>();
  const elapsedValues: (number | null)[] = [];
  const waitValues: (number | null)[] = [];
  const exclusionReasons: string[] = [];

  let hasPartialOrInvalid = false;
  let hasMissingMandatory = false;
  let hasMandatoryOrderGap = false;
  let hasEvidenceGap = false;
  let hasUnauthorizedAlternative = false;
  let hasUnknownRoute = false;
  let hasUnsafeTiming = false;
  let hasConformanceViolation = false;
  let incompleteCount = 0;

  // Identify mandatory controls in SOP for this route
  // "Do not treat ordinary Required steps as Mandatory controls."
  const mandatorySteps = sopSteps
    .filter((s) => s.route.toLowerCase() === routeName.toLowerCase() && s.control === 'Mandatory')
    .sort((a, b) => a.sequence - b.sequence);

  const allRouteSteps = sopSteps
    .filter((s) => s.route.toLowerCase() === routeName.toLowerCase())
    .sort((a, b) => a.sequence - b.sequence);

  for (const c of cases) {
    caseIds.push(c.caseId);
    (c.evidenceIds || []).forEach((id) => evidenceIdsSet.add(id));

    // C17: Canonical ConformanceResult check
    const conf = conformanceMap.get(c.caseId);
    if (conf) {
      if (!complianceGuard.isSafeConforming(conf)) {
        hasConformanceViolation = true;
      }
    }

    // Data quality check (partial, unreliable, or invalid)
    if (
      c.dataQuality !== 'complete' ||
      c.flags.some((f) => f.includes('PARTIAL') || f.includes('UNRELIABLE') || f.includes('DATA_QUALITY'))
    ) {
      hasPartialOrInvalid = true;
    }

    // Evidence gap check
    if (
      !c.evidenceIds ||
      c.evidenceIds.length === 0 ||
      c.flags.some((f) => f.includes('EVIDENCE_GAP'))
    ) {
      hasEvidenceGap = true;
    }

    // Completion check
    if (c.status !== 'Completed' || c.elapsedKind !== 'final') {
      incompleteCount += 1;
    }

    // Unknown, ambiguous, or novel route check
    if (
      c.route.toLowerCase() === 'unknown' ||
      c.route.startsWith('Ambiguous') ||
      c.flags.includes('UNKNOWN_ROUTE') ||
      c.flags.some((f) => f.includes('UNKNOWN') || f.includes('AMBIGUOUS') || f.includes('NOVEL'))
    ) {
      hasUnknownRoute = true;
    }

    // Unauthorized alternative check on case level
    if (classification !== 'standard') {
      const ci = caseInputMap.get(c.caseId);
      if (ci && ci.routeAuthorization !== 'Approved') {
        hasUnauthorizedAlternative = true;
      }
    }
    if (
      c.flags.includes('UNAUTHORIZED_ALTERNATIVE') ||
      c.flags.some((f) => f.includes('UNAUTHORIZED'))
    ) {
      hasUnauthorizedAlternative = true;
    }

    // Conformance flags on case
    if (
      c.flags.includes('MISSING_MANDATORY') ||
      c.flags.some((f) => f.includes('NON_COMPLIANT') || f.includes('MISSING_MANDATORY'))
    ) {
      hasMissingMandatory = true;
    }
    if (
      c.flags.includes('MANDATORY_ORDER_GAP') ||
      c.flags.some((f) => f.includes('MANDATORY_ORDER'))
    ) {
      hasMandatoryOrderGap = true;
    }

    // Occurrence-aware mandatory control presence & order validation
    // "Validate mandatory control presence and order using validated completed occurrences."
    if (mandatorySteps.length > 0) {
      const completedActivities =
        c.completedPath && c.completedPath.length > 0
          ? c.completedPath
          : (c.activities || []).filter((a) => a.endMs != null).map((a) => a.name);

      const candidateOccurrences = completedActivities.map((activity, index) => ({
        activity,
        index,
        used: false,
      }));

      const matchedMandatory: { step: SOPStep; observedIndex: number }[] = [];

      for (const m of mandatorySteps) {
        const occ = candidateOccurrences.find((co) => !co.used && co.activity === m.activity);
        if (occ) {
          occ.used = true;
          matchedMandatory.push({ step: m, observedIndex: occ.index });
        } else {
          hasMissingMandatory = true;
        }
      }

      // Check order between mandatory controls
      for (let i = 0; i < matchedMandatory.length; i++) {
        for (let j = i + 1; j < matchedMandatory.length; j++) {
          if (matchedMandatory[i].step.sequence < matchedMandatory[j].step.sequence) {
            if (matchedMandatory[i].observedIndex > matchedMandatory[j].observedIndex) {
              hasMandatoryOrderGap = true;
            }
          }
        }
      }

      // Check order against later steps in SOP
      for (const mMatch of matchedMandatory) {
        for (const laterStep of allRouteSteps) {
          if (laterStep.sequence > mMatch.step.sequence) {
            const laterIdx = completedActivities.indexOf(laterStep.activity);
            if (laterIdx !== -1 && laterIdx < mMatch.observedIndex) {
              hasMandatoryOrderGap = true;
            }
          }
        }
      }
    }

    // Timing safety / overlapping check
    if (
      c.flags.some(
        (f) =>
          f.includes('OVERLAP') ||
          f.includes('UNSAFE_TIMING') ||
          f.includes('TIMING_GAP')
      )
    ) {
      hasUnsafeTiming = true;
    }

    if (c.activities && c.activities.length > 0) {
      for (let i = 0; i < c.activities.length; i++) {
        const act = c.activities[i];
        if (act.startMs != null && act.endMs != null && act.endMs < act.startMs) {
          hasUnsafeTiming = true;
        }
        if (act.waitMin != null && act.waitMin < 0) {
          hasUnsafeTiming = true;
        }
        if (act.processMin != null && act.processMin < 0) {
          hasUnsafeTiming = true;
        }
        if (i > 0) {
          const prev = c.activities[i - 1];
          if (prev.startMs != null && act.startMs != null && act.startMs < prev.startMs) {
            hasUnsafeTiming = true;
          }
          if (prev.endMs != null && act.startMs != null && act.startMs < prev.endMs) {
            hasUnsafeTiming = true;
          }
        }
      }
    }

    elapsedValues.push(c.elapsedMin);
    // Accumulate wait time across activities
    let totalCaseWait = 0;
    let hasWait = false;
    for (const act of c.activities || []) {
      if (typeof act.waitMin === 'number' && act.waitMin >= 0) {
        totalCaseWait += act.waitMin;
        hasWait = true;
      }
    }
    waitValues.push(hasWait ? totalCaseWait : null);
  }

  const elapsedStats = calculateDurationStats(elapsedValues);
  const waitStats = calculateDurationStats(waitValues);

  // Build exclusion reasons
  if (cases.length < MINIMUM_COHORT_SIZE) {
    exclusionReasons.push(`Insufficient cohort size (${cases.length} < minimum ${MINIMUM_COHORT_SIZE}).`);
  }

  if (classification === 'unauthorized' || hasUnauthorizedAlternative) {
    exclusionReasons.push('Unauthorized alternative route rejected by policy.');
  }

  if (classification === 'unfamiliar_recurring') {
    exclusionReasons.push('Unfamiliar recurring variant requires process-owner review before comparison.');
  }

  if (hasMissingMandatory) {
    exclusionReasons.push('Contains cases with missing mandatory controls or compliance violations.');
  }

  if (hasMandatoryOrderGap) {
    exclusionReasons.push('Contains cases with mandatory control order violations (MANDATORY_ORDER_GAP) or missing mandatory controls.');
  }

  if (hasEvidenceGap) {
    exclusionReasons.push('Contains cases with evidence gaps (EVIDENCE_GAP).');
  }

  if (hasPartialOrInvalid) {
    exclusionReasons.push('Unreliable evidence or incomplete data quality records present.');
  }

  if (incompleteCount > 0) {
    exclusionReasons.push(`Contains ${incompleteCount} incomplete cases; final elapsed comparison requires verified completion.`);
  }

  if (hasUnknownRoute) {
    exclusionReasons.push('Contains cases with unknown route or ambiguous reference path.');
  }

  if (hasUnsafeTiming) {
    exclusionReasons.push('Contains cases with overlapping or unsafe timing evidence.');
  }

  if (hasConformanceViolation) {
    exclusionReasons.push('Contains cases with canonical compliance violations or non-conforming verdicts.');
  }

  if (elapsedStats.count === 0 || waitStats.count === 0) {
    exclusionReasons.push('Insufficient valid timing data.');
  }

  const isEligible =
    exclusionReasons.length === 0 &&
    (classification === 'standard' || classification === 'approved_alternative') &&
    !hasMissingMandatory &&
    !hasMandatoryOrderGap &&
    !hasEvidenceGap &&
    !hasUnauthorizedAlternative &&
    !hasPartialOrInvalid &&
    !hasUnknownRoute &&
    !hasUnsafeTiming &&
    !hasConformanceViolation &&
    incompleteCount === 0 &&
    cases.length >= MINIMUM_COHORT_SIZE;

  const complianceStatus: RouteMetrics['complianceStatus'] =
    hasMissingMandatory || hasMandatoryOrderGap || classification === 'unauthorized' || hasUnauthorizedAlternative
      ? 'non_compliant'
      : classification === 'unfamiliar_recurring' || hasUnknownRoute || incompleteCount > 0
        ? 'review_required'
        : 'compliant';

  const evidenceQuality: RouteMetrics['evidenceQuality'] =
    hasPartialOrInvalid || hasEvidenceGap ? 'partial' : 'complete';

  return {
    route: routeName,
    classification,
    caseCount: cases.length,
    caseIds: caseIds.sort(),
    evidenceIds: Array.from(evidenceIdsSet).sort(),
    elapsed: elapsedStats,
    wait: waitStats,
    complianceStatus,
    evidenceQuality,
    reasonsExcludedFromComparison: exclusionReasons,
    isEligibleForComparison: isEligible,
  };
}

/**
 * Performs compliance-aware route optimization and controlled cohort comparisons.
 * Strict rules:
 * - Minimum cohort size: 5
 * - Strictly comparable cohorts (same priority and complexity) using canonical cohort helper
 * - Excludes unauthorized routes, evidence gaps, mandatory order gaps, and missing mandatory controls
 * - Observational language only ("observed to have lower median waiting time", never claiming causality)
 */
export function analyzeRouteOptimization(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  sopSteps: SOPStep[] = [],
  conformanceResults: ConformanceResult[] = []
): OptimizationAnalysisResult {
  if (!cases || cases.length === 0) {
    return {
      totalRoutes: 0,
      routes: [],
      comparisons: [],
      processOwnerReviewItems: [],
      excludedRoutes: [],
    };
  }

  const caseInputMap = new Map<string, CaseInput>();
  for (const ci of caseInputs) {
    caseInputMap.set(ci.caseId, ci);
  }

  // 1. Group cases by route
  const casesByRoute = new Map<string, CaseResult[]>();
  for (const c of cases) {
    const route = c.route || 'Standard';
    const list = casesByRoute.get(route) ?? [];
    list.push(c);
    casesByRoute.set(route, list);
  }

  const routeMetricsList: RouteMetrics[] = [];
  const reviewItems: OptimizationAnalysisResult['processOwnerReviewItems'] = [];
  const excludedRoutesList: OptimizationAnalysisResult['excludedRoutes'] = [];

  for (const [routeName, routeCases] of casesByRoute.entries()) {
    const metrics = evaluateRouteMetrics(routeName, routeCases, caseInputs, sopSteps, conformanceResults);
    routeMetricsList.push(metrics);

    if (metrics.classification === 'unfamiliar_recurring') {
      reviewItems.push({
        route: routeName,
        caseCount: metrics.caseCount,
        caseIds: metrics.caseIds,
        description: `Unfamiliar recurring route observed across ${metrics.caseCount} cases. Requires process-owner operational review.`,
      });
    }

    if (!metrics.isEligibleForComparison) {
      excludedRoutesList.push({
        route: routeName,
        caseCount: metrics.caseCount,
        reasons: metrics.reasonsExcludedFromComparison,
      });
    }
  }

  // 2. Identify standard routes and eligible approved alternative routes
  const eligibleRoutes = routeMetricsList.filter((r) => r.isEligibleForComparison);
  const standardRouteMetrics = eligibleRoutes.filter((r) => r.classification === 'standard');
  const alternativeRouteMetrics = eligibleRoutes.filter((r) => r.classification === 'approved_alternative');

  const comparisons: RouteComparison[] = [];

  // 3. Compare comparable cohorts using canonical cohort helper selectCaseCohort
  for (const std of standardRouteMetrics) {
    const stdCases = casesByRoute.get(std.route) ?? [];

    for (const alt of alternativeRouteMetrics) {
      const altCases = casesByRoute.get(alt.route) ?? [];

      // Extract unique cohort combinations (priority, complexity) across these cases
      const cohortKeys = new Set<string>();
      for (const c of [...stdCases, ...altCases]) {
        const ci = caseInputMap.get(c.caseId);
        const priority = ci?.priority || 'Standard';
        const complexity = ci?.complexity || 'Standard';
        cohortKeys.add(`${priority}::${complexity}`);
      }

      for (const key of cohortKeys) {
        const [priority, complexity] = key.split('::');

        // Consume canonical cohort helper selectCaseCohort
        const stdCohortCases = selectCaseCohort(stdCases, caseInputs, { priority, complexity });
        const altCohortCases = selectCaseCohort(altCases, caseInputs, { priority, complexity });

        // Both cohorts within this cohort group must meet minimum size (5)
        if (stdCohortCases.length < MINIMUM_COHORT_SIZE || altCohortCases.length < MINIMUM_COHORT_SIZE) {
          continue;
        }

        const stdElapsed = calculateDurationStats(stdCohortCases.map((c) => c.elapsedMin));
        const stdWait = calculateDurationStats(stdCohortCases.map((c) => sumCaseWait(c)));
        const altElapsed = calculateDurationStats(altCohortCases.map((c) => c.elapsedMin));
        const altWait = calculateDurationStats(altCohortCases.map((c) => sumCaseWait(c)));

        const evidenceSet = new Set<string>();
        stdCohortCases.forEach((c) => (c.evidenceIds || []).forEach((id) => evidenceSet.add(id)));
        altCohortCases.forEach((c) => (c.evidenceIds || []).forEach((id) => evidenceSet.add(id)));

        // Craft observational comparison statement
        let summary = `For ${priority} priority and ${complexity} complexity cases, route "${alt.route}" was observed with a median waiting time of ${altWait.median} min compared to ${stdWait.median} min on standard route "${std.route}".`;
        if (altWait.median !== null && stdWait.median !== null) {
          if (altWait.median < stdWait.median) {
            summary = `This route was observed to have lower median waiting time (${altWait.median} min vs. ${stdWait.median} min on "${std.route}"). Observed difference: ${Math.round((stdWait.median - altWait.median) * 10) / 10} min.`;
          } else {
            summary = `This route was observed to have higher or equal median waiting time (${altWait.median} min vs. ${stdWait.median} min on "${std.route}").`;
          }
        }

        const caveats = [
          'Observational finding: indicates observed correlation across historical cases, not causal speed guarantees.',
          'Recommendation is conditioned on verified compliance and standard control equivalence.',
          `Sample size: ${stdCohortCases.length} standard cases, ${altCohortCases.length} alternative cases.`,
        ];

        comparisons.push({
          standardRoute: std.route,
          alternativeRoute: alt.route,
          cohort: { priority, complexity },
          sampleSize: {
            standard: stdCohortCases.length,
            alternative: altCohortCases.length,
          },
          metrics: {
            standardElapsedMedian: stdElapsed.median,
            standardElapsedMean: stdElapsed.mean,
            standardWaitMedian: stdWait.median,
            standardWaitMean: stdWait.mean,
            alternativeElapsedMedian: altElapsed.median,
            alternativeElapsedMean: altElapsed.mean,
            alternativeWaitMedian: altWait.median,
            alternativeWaitMean: altWait.mean,
          },
          observationalSummary: summary,
          caveats,
          sourceCaseIds: {
            standard: stdCohortCases.map((c) => c.caseId).sort(),
            alternative: altCohortCases.map((c) => c.caseId).sort(),
          },
          evidenceIds: Array.from(evidenceSet).sort(),
        });
      }
    }
  }

  return {
    totalRoutes: routeMetricsList.length,
    routes: routeMetricsList,
    comparisons,
    processOwnerReviewItems: reviewItems,
    excludedRoutes: excludedRoutesList,
  };
}

function sumCaseWait(c: CaseResult): number | null {
  let sum = 0;
  let hasValid = false;
  for (const act of c.activities || []) {
    if (typeof act.waitMin === 'number' && act.waitMin >= 0) {
      sum += act.waitMin;
      hasValid = true;
    }
  }
  return hasValid ? sum : null;
}
