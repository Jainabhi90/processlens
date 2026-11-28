import type { CaseResult, CaseInput, SOPStep } from '../../contracts';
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

  // Check if any case with this route has explicit routeAuthorization
  const caseInputsForRoute = caseInputs.filter((ci) => {
    const matchingResult = caseResults.find((cr) => cr.caseId === ci.caseId);
    return matchingResult && matchingResult.route.toLowerCase() === lowerRoute;
  });

  const hasAuthorizedFlag = caseInputsForRoute.some((ci) => {
    const auth = ci.routeAuthorization ? ci.routeAuthorization.toLowerCase() : '';
    return auth === 'approved' || auth === 'authorized' || auth === 'expedited' || auth === 'fasttrack';
  });

  const isConfiguredInSop = sopRoutes.has(lowerRoute);

  if (isConfiguredInSop || hasAuthorizedFlag) {
    return 'approved_alternative';
  }

  // Check if explicit unauthorized tag exists
  const hasUnauthorizedFlag = caseInputsForRoute.some((ci) => {
    const auth = ci.routeAuthorization ? ci.routeAuthorization.toLowerCase() : '';
    return auth === 'unauthorized' || auth === 'rejected' || auth === 'prohibited';
  });

  if (hasUnauthorizedFlag) {
    return 'unauthorized';
  }

  // If recurring (more than 1 case) but not in SOP and not authorized
  return 'unfamiliar_recurring';
}

/**
 * Computes individual route metrics and evaluates comparison eligibility.
 */
export function evaluateRouteMetrics(
  routeName: string,
  cases: CaseResult[],
  caseInputs: CaseInput[],
  sopSteps: SOPStep[]
): RouteMetrics {
  const classification = classifyRoute(routeName, sopSteps, caseInputs, cases);
  const caseIds: string[] = [];
  const evidenceIdsSet = new Set<string>();
  const elapsedValues: (number | null)[] = [];
  const waitValues: (number | null)[] = [];
  const exclusionReasons: string[] = [];

  let hasPartialOrInvalid = false;
  let hasMissingMandatoryControls = false;
  let incompleteCount = 0;

  // Identify mandatory controls in SOP for this route
  const mandatoryActivities = sopSteps
    .filter((s) => s.route.toLowerCase() === routeName.toLowerCase() && (s.control === 'Mandatory' || s.control === 'Required'))
    .map((s) => s.activity);

  for (const c of cases) {
    caseIds.push(c.caseId);
    c.evidenceIds.forEach((id) => evidenceIdsSet.add(id));

    if (c.dataQuality !== 'complete') {
      hasPartialOrInvalid = true;
    }

    if (c.status.toLowerCase() !== 'completed') {
      incompleteCount += 1;
    }

    // Check mandatory control compliance
    if (mandatoryActivities.length > 0) {
      const caseActivities = new Set(c.activities.map((a) => a.name));
      const missing = mandatoryActivities.some((ma) => !caseActivities.has(ma));
      if (missing) {
        hasMissingMandatoryControls = true;
      }
    }

    // Check conformance flags on case
    if (c.flags.some((f) => f.includes('NON_COMPLIANT') || f.includes('MISSING_MANDATORY') || f.includes('UNAUTHORIZED'))) {
      hasMissingMandatoryControls = true;
    }

    elapsedValues.push(c.elapsedMin);
    // Accumulate wait time across activities
    let totalCaseWait = 0;
    let hasWait = false;
    for (const act of c.activities) {
      if (typeof act.waitMin === 'number' && act.waitMin >= 0) {
        totalCaseWait += act.waitMin;
        hasWait = true;
      }
    }
    waitValues.push(hasWait ? totalCaseWait : null);
  }

  const elapsedStats = calculateDurationStats(elapsedValues);
  const waitStats = calculateDurationStats(waitValues);

  // Check eligibility criteria
  if (cases.length < MINIMUM_COHORT_SIZE) {
    exclusionReasons.push(`Insufficient cohort size (${cases.length} < minimum ${MINIMUM_COHORT_SIZE}).`);
  }

  if (classification === 'unauthorized') {
    exclusionReasons.push('Unauthorized alternative route rejected by policy.');
  }

  if (classification === 'unfamiliar_recurring') {
    exclusionReasons.push('Unfamiliar recurring variant requires process-owner review before comparison.');
  }

  if (hasMissingMandatoryControls) {
    exclusionReasons.push('Contains cases with missing mandatory controls or compliance violations.');
  }

  if (hasPartialOrInvalid) {
    exclusionReasons.push('Unreliable evidence or incomplete data quality records present.');
  }

  if (incompleteCount > 0) {
    exclusionReasons.push(`Contains ${incompleteCount} incomplete cases; final elapsed comparison requires verified completion.`);
  }

  if (elapsedStats.count === 0 || waitStats.count === 0) {
    exclusionReasons.push('Insufficient valid timing data.');
  }

  const isEligible = exclusionReasons.length === 0 && (classification === 'standard' || classification === 'approved_alternative');
  const complianceStatus = hasMissingMandatoryControls || classification === 'unauthorized' ? 'non_compliant' : classification === 'unfamiliar_recurring' ? 'review_required' : 'compliant';
  const evidenceQuality = hasPartialOrInvalid ? 'partial' : 'complete';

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
 * - Strictly comparable cohorts (same priority and complexity)
 * - Excludes unauthorized routes and missing mandatory controls
 * - Observational language only ("observed to have lower median waiting time", never claiming causality)
 */
export function analyzeRouteOptimization(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  sopSteps: SOPStep[] = []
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
    const metrics = evaluateRouteMetrics(routeName, routeCases, caseInputs, sopSteps);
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

  // Group by cohort (Priority & Complexity) to ensure equivalent comparison cohorts
  for (const std of standardRouteMetrics) {
    const stdCases = casesByRoute.get(std.route) ?? [];

    for (const alt of alternativeRouteMetrics) {
      const altCases = casesByRoute.get(alt.route) ?? [];

      // Check cohort metadata equivalence (e.g. High Priority + Low Complexity)
      // Group both sets of cases by priority + complexity
      const stdCohorts = groupCasesByCohort(stdCases, caseInputMap);
      const altCohorts = groupCasesByCohort(altCases, caseInputMap);

      for (const [cohortKey, stdCohortCases] of stdCohorts.entries()) {
        const altCohortCases = altCohorts.get(cohortKey);
        if (!altCohortCases) continue;

        // Both cohorts within this cohort group must meet minimum size (5)
        if (stdCohortCases.length < MINIMUM_COHORT_SIZE || altCohortCases.length < MINIMUM_COHORT_SIZE) {
          continue;
        }

        const [priority, complexity] = cohortKey.split('::');

        const stdElapsed = calculateDurationStats(stdCohortCases.map((c) => c.elapsedMin));
        const stdWait = calculateDurationStats(stdCohortCases.map((c) => sumCaseWait(c)));
        const altElapsed = calculateDurationStats(altCohortCases.map((c) => c.elapsedMin));
        const altWait = calculateDurationStats(altCohortCases.map((c) => sumCaseWait(c)));

        const evidenceSet = new Set<string>();
        stdCohortCases.forEach((c) => c.evidenceIds.forEach((id) => evidenceSet.add(id)));
        altCohortCases.forEach((c) => c.evidenceIds.forEach((id) => evidenceSet.add(id)));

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
  for (const act of c.activities) {
    if (typeof act.waitMin === 'number' && act.waitMin >= 0) {
      sum += act.waitMin;
      hasValid = true;
    }
  }
  return hasValid ? sum : null;
}

function groupCasesByCohort(
  cases: CaseResult[],
  caseInputMap: Map<string, CaseInput>
): Map<string, CaseResult[]> {
  const map = new Map<string, CaseResult[]>();
  for (const c of cases) {
    const ci = caseInputMap.get(c.caseId);
    const priority = ci?.priority || 'Standard';
    const complexity = ci?.complexity || 'Standard';
    const key = `${priority}::${complexity}`;
    const list = map.get(key) ?? [];
    list.push(c);
    map.set(key, list);
  }
  return map;
}
