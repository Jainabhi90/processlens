import type { CaseInput, CaseResult, ConformanceResult, SOPStep } from '../../contracts';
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
    caseInputsForRoute.some((ci) => ci.routeAuthorization === 'Approved');

  if (hasExplicitApproved) {
    return 'approved_alternative';
  }

  const isConfiguredInSop = sopRoutes.has(lowerRoute);
  if (isConfiguredInSop) {
    // Configured in SOP as alternative route, but lacks explicit 'Approved' route authorization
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
 * - C17: Consumes canonical ConformanceResult[] if provided and rejects non-conforming cohorts
 *   (e.g. verdict review/control-gap or flags REQUIRED_STEP_GAP/MISSING_MANDATORY).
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
  let hasCanonicalConformanceViolation = false;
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

    // Data quality check
    if (c.dataQuality !== 'complete') {
      hasPartialOrInvalid = true;
    }

    // Evidence gap check
    if (!c.evidenceIds || c.evidenceIds.length === 0 || c.flags.includes('EVIDENCE_GAP')) {
      hasEvidenceGap = true;
    }

    // Completion check
    if (c.status !== 'Completed' || c.elapsedKind !== 'final') {
      incompleteCount += 1;
    }

    // Unknown route check
    if (
      c.route.toLowerCase() === 'unknown' ||
      c.route.startsWith('Ambiguous') ||
      c.flags.includes('UNKNOWN_ROUTE')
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
    if (c.flags.includes('UNAUTHORIZED_ALTERNATIVE') || c.flags.some((f) => f.includes('UNAUTHORIZED'))) {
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

    // C17: Canonical conformance check using complianceGuard
    const conf = conformanceMap.get(c.caseId);
    if (conf) {
      if (!complianceGuard.isSafeConforming(conf)) {
        hasCanonicalConformanceViolation = true;
      }
      if (complianceGuard.hasMandatoryControlGap(conf)) {
        hasMissingMandatory = true;
      }
      if (complianceGuard.isUnauthorizedAlternative(conf)) {
        hasUnauthorizedAlternative = true;
      }
      if (complianceGuard.hasUnreliableEvidence(conf)) {
        hasEvidenceGap = true;
      }
      if (complianceGuard.isUnknownEligibility(conf)) {
        hasUnknownRoute = true;
      }
    }

    // Occurrence-aware mandatory control presence & order validation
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

    // Timing safety / overlapping check (PR #25 physical overlap preserved)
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

  if (hasCanonicalConformanceViolation) {
    exclusionReasons.push('Contains cases with canonical conformance violations (review or control-gap).');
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
    !hasCanonicalConformanceViolation &&
    incompleteCount === 0 &&
    cases.length >= MINIMUM_COHORT_SIZE;

  const complianceStatus: RouteMetrics['complianceStatus'] =
    hasMissingMandatory || hasMandatoryOrderGap || classification === 'unauthorized' || hasUnauthorizedAlternative
      ? 'non_compliant'
      : classification === 'unfamiliar_recurring' || hasUnknownRoute || incompleteCount > 0 || hasCanonicalConformanceViolation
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
 * Analyzes alternative routes and produces safe, compliance-bounded optimization recommendations.
 */
export function analyzeRouteOptimization(
  cases: CaseResult[],
  caseInputs: CaseInput[],
  sopSteps: SOPStep[],
  conformanceResults: ConformanceResult[] = []
): OptimizationAnalysisResult {
  // Group cases by route
  const casesByRoute = new Map<string, CaseResult[]>();
  for (const c of cases) {
    const route = c.route || 'Unknown';
    let arr = casesByRoute.get(route);
    if (!arr) {
      arr = [];
      casesByRoute.set(route, arr);
    }
    arr.push(c);
  }

  const routes: RouteMetrics[] = [];
  const excludedRoutes: OptimizationAnalysisResult['excludedRoutes'] = [];
  const processOwnerReviewItems: OptimizationAnalysisResult['processOwnerReviewItems'] = [];

  for (const [routeName, routeCases] of casesByRoute.entries()) {
    const metrics = evaluateRouteMetrics(routeName, routeCases, caseInputs, sopSteps, conformanceResults);
    routes.push(metrics);

    if (!metrics.isEligibleForComparison) {
      excludedRoutes.push({
        route: routeName,
        caseCount: routeCases.length,
        reasons: metrics.reasonsExcludedFromComparison,
      });
    }

    if (metrics.classification === 'unfamiliar_recurring') {
      processOwnerReviewItems.push({
        route: routeName,
        caseCount: routeCases.length,
        caseIds: routeCases.map((c) => c.caseId).sort(),
        description: `Unfamiliar recurring route observed across ${routeCases.length} cases. Requires process-owner operational review.`,
      });
    }
  }

  // Find standard route
  const standardRouteMetrics = routes.find(
    (r) => r.classification === 'standard' && r.isEligibleForComparison
  );

  const comparisons: RouteComparison[] = [];

  if (standardRouteMetrics) {
    const standardCases = casesByRoute.get(standardRouteMetrics.route) || [];

    // Eligible approved alternative routes
    const eligibleAlternatives = routes.filter(
      (r) => r.classification === 'approved_alternative' && r.isEligibleForComparison
    );

    for (const altMetrics of eligibleAlternatives) {
      const altCases = casesByRoute.get(altMetrics.route) || [];

      // Partition into (priority, complexity) cohorts
      const caseInputMap = new Map(caseInputs.map((ci) => [ci.caseId, ci]));

      const cohorts = new Set<string>();
      for (const c of [...standardCases, ...altCases]) {
        const ci = caseInputMap.get(c.caseId);
        if (ci) {
          cohorts.add(`${ci.priority || 'Unknown'}|${ci.complexity || 'Unknown'}`);
        }
      }

      for (const cohortKey of cohorts) {
        const [priority, complexity] = cohortKey.split('|');

        const stdCohortCases = selectCaseCohort(standardCases, caseInputs, { priority, complexity });
        const altCohortCases = selectCaseCohort(altCases, caseInputs, { priority, complexity });

        if (
          stdCohortCases.length >= MINIMUM_COHORT_SIZE &&
          altCohortCases.length >= MINIMUM_COHORT_SIZE
        ) {
          const stdCohortElapsed = calculateDurationStats(stdCohortCases.map((c) => c.elapsedMin));
          const altCohortElapsed = calculateDurationStats(altCohortCases.map((c) => c.elapsedMin));

          // Calculate wait duration stats for cohort
          const stdCohortWaitValues: number[] = [];
          for (const sc of stdCohortCases) {
            let tw = 0;
            for (const act of sc.activities || []) {
              if (typeof act.waitMin === 'number' && act.waitMin >= 0) tw += act.waitMin;
            }
            stdCohortWaitValues.push(tw);
          }

          const altCohortWaitValues: number[] = [];
          for (const ac of altCohortCases) {
            let tw = 0;
            for (const act of ac.activities || []) {
              if (typeof act.waitMin === 'number' && act.waitMin >= 0) tw += act.waitMin;
            }
            altCohortWaitValues.push(tw);
          }

          const stdCohortWait = calculateDurationStats(stdCohortWaitValues);
          const altCohortWait = calculateDurationStats(altCohortWaitValues);

          const evidenceIds: string[] = [];
          [...stdCohortCases, ...altCohortCases].forEach((c) => {
            (c.evidenceIds || []).forEach((id) => evidenceIds.push(id));
          });

          // Purely observational language check
          const summary =
            `In this dataset, for cases with ${priority} priority and ${complexity} complexity, ` +
            `"${altMetrics.route}" had a median waiting duration of ${altCohortWait.median ?? 'N/A'} min ` +
            `(mean: ${altCohortWait.mean ?? 'N/A'} min, n=${altCohortCases.length}) compared to ` +
            `${stdCohortWait.median ?? 'N/A'} min (mean: ${stdCohortWait.mean ?? 'N/A'} min, n=${stdCohortCases.length}) ` +
            `for "${standardRouteMetrics.route}". This route was observed to have lower median waiting time in the recorded cases.`;

          comparisons.push({
            standardRoute: standardRouteMetrics.route,
            alternativeRoute: altMetrics.route,
            cohort: { priority, complexity },
            sampleSize: {
              standard: stdCohortCases.length,
              alternative: altCohortCases.length,
            },
            metrics: {
              standardElapsedMedian: stdCohortElapsed.median,
              standardElapsedMean: stdCohortElapsed.mean,
              standardWaitMedian: stdCohortWait.median,
              standardWaitMean: stdCohortWait.mean,
              alternativeElapsedMedian: altCohortElapsed.median,
              alternativeElapsedMean: altCohortElapsed.mean,
              alternativeWaitMedian: altCohortWait.median,
              alternativeWaitMean: altCohortWait.mean,
            },
            observationalSummary: summary,
            caveats: [
              'Observed historical correlation only; does not prove causality or guarantee future duration reductions.',
              'Comparison is strictly conditioned on identical Priority and Complexity cohort controls.',
              'Requires sufficient cohort sample size (n >= 5) in both standard and alternative branches.',
            ],
            sourceCaseIds: {
              standard: stdCohortCases.map((c) => c.caseId).sort(),
              alternative: altCohortCases.map((c) => c.caseId).sort(),
            },
            evidenceIds: Array.from(new Set(evidenceIds)).sort(),
          });
        }
      }
    }
  }

  return {
    totalRoutes: routes.length,
    routes,
    comparisons,
    processOwnerReviewItems,
    excludedRoutes,
  };
}
