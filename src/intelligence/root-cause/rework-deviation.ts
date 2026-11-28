import type { CaseResult, SOPStep } from '../../contracts';
import type { RootCauseHypothesis, InvestigationOptions } from './types';
import {
  cleanDurations,
  compareCohortMetrics,
} from './statistics';
import { hasCaseRouteDeviation } from './handoffs';

/**
 * Investigates specific activities subject to repeat executions (rework loops)
 * and evaluates their association with increased waiting or elapsed time.
 */
export function analyzeReworkBottlenecks(
  cases: CaseResult[],
  options: InvestigationOptions = {}
): RootCauseHypothesis[] {
  const minSampleSize = options.minSampleSize ?? 5;
  const hypotheses: RootCauseHypothesis[] = [];

  // Group cases by activity rework
  const reworkByActivity = new Map<
    string,
    {
      reworkCaseIds: Set<string>;
      nonReworkCaseIds: Set<string>;
      reworkEvidenceIds: Set<string>;
    }
  >();

  for (const c of cases) {
    const actCounts = new Map<string, number>();
    for (const act of c.activities) {
      actCounts.set(act.name, (actCounts.get(act.name) ?? 0) + 1);
    }

    for (const [name, count] of actCounts.entries()) {
      let entry = reworkByActivity.get(name);
      if (!entry) {
        entry = {
          reworkCaseIds: new Set(),
          nonReworkCaseIds: new Set(),
          reworkEvidenceIds: new Set(),
        };
        reworkByActivity.set(name, entry);
      }

      if (count > 1) {
        entry.reworkCaseIds.add(c.caseId);
        // Add evidence IDs for this activity
        for (const act of c.activities) {
          if (act.name === name) {
            if (act.startEventId) entry.reworkEvidenceIds.add(act.startEventId);
            if (act.endEventId) entry.reworkEvidenceIds.add(act.endEventId);
          }
        }
      } else {
        entry.nonReworkCaseIds.add(c.caseId);
      }
    }
  }

  // Generate hypothesis for activities with rework
  for (const [activityName, entry] of reworkByActivity.entries()) {
    const reworkCases = cases.filter((c) => entry.reworkCaseIds.has(c.caseId));
    const nonReworkCases = cases.filter((c) => entry.nonReworkCaseIds.has(c.caseId));

    if (reworkCases.length === 0) continue;

    const reworkElapsed = cleanDurations(reworkCases.map((c) => c.elapsedMin));
    const nonReworkElapsed = cleanDurations(nonReworkCases.map((c) => c.elapsedMin));

    const stats = compareCohortMetrics(
      `Elapsed Time for Activity "${activityName}" Rework (min)`,
      reworkElapsed,
      nonReworkElapsed,
      minSampleSize
    );

    const hasSufficient = stats.hasSufficientEvidence;
    const meanDiff = stats.differenceMean;
    const isDifferent = meanDiff !== null && Math.abs(meanDiff) > 0.001;

    let status: RootCauseHypothesis['status'] = 'no_significant_difference';
    if (!hasSufficient) {
      status = 'insufficient_sample';
    } else if (isDifferent && (stats.pValue === null || stats.pValue <= (options.significanceLevel ?? 0.05))) {
      status = 'sufficient_evidence';
    }

    const diffText =
      meanDiff !== null && meanDiff > 0
        ? `${meanDiff} min higher`
        : meanDiff !== null && meanDiff < 0
          ? `${Math.abs(meanDiff)} min lower`
          : 'equal to';

    hypotheses.push({
      id: `HYP-REWORK-${activityName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`,
      title: `Rework Loop Analysis: Activity "${activityName}"`,
      category: 'rework_loop',
      status,
      observedFinding: `Cases experiencing rework on "${activityName}" (N = ${stats.delayedSampleSize}) averaged an elapsed duration of ${stats.delayedCohortMean ?? 'N/A'} min compared to ${stats.baselineCohortMean ?? 'N/A'} min for cases executing it only once (N = ${stats.baselineSampleSize}), an observed difference of ${diffText}.`,
      supportingStatistics: stats,
      hypothesis: `Repeated iterations of "${activityName}" are statistically associated with process cycle expansion. Iterative revisitation indicates potential ambiguity in upstream inputs or initial approval criteria.`,
      limitation: `Observational association does not prove causality. Higher cycle time may stem from intrinsic case complexity or external client response latency rather than rework inefficiencies. No employee capability or performance inferences are made.`,
      recommendedHumanInvestigation: `Audit the input documents submitted prior to the second execution of "${activityName}" to identify recurrent deficiency patterns or validation rejections.`,
      sourceCaseIds: Array.from(entry.reworkCaseIds).sort(),
      activityNames: [activityName],
      evidenceIds: Array.from(entry.reworkEvidenceIds).sort(),
    });
  }

  // Sort by delayed sample size descending
  hypotheses.sort(
    (a, b) =>
      b.supportingStatistics.delayedSampleSize -
      a.supportingStatistics.delayedSampleSize
  );

  return hypotheses;
}

/**
 * Investigates process route deviations and their timing impact.
 */
export function analyzeRouteDeviationImpact(
  cases: CaseResult[],
  sopSteps: SOPStep[] = [],
  options: InvestigationOptions = {}
): RootCauseHypothesis[] {
  if (sopSteps.length === 0 && !cases.some((c) => c.flags.length > 0)) {
    return [];
  }

  const minSampleSize = options.minSampleSize ?? 5;
  const deviatingCases: CaseResult[] = [];
  const conformingCases: CaseResult[] = [];

  for (const c of cases) {
    if (hasCaseRouteDeviation(c, sopSteps)) {
      deviatingCases.push(c);
    } else {
      conformingCases.push(c);
    }
  }

  if (deviatingCases.length === 0 || conformingCases.length === 0) {
    return [];
  }

  const devElapsed = cleanDurations(deviatingCases.map((c) => c.elapsedMin));
  const confElapsed = cleanDurations(conformingCases.map((c) => c.elapsedMin));

  const stats = compareCohortMetrics(
    'Elapsed Time (min): Route Deviations vs Conforming Path',
    devElapsed,
    confElapsed,
    minSampleSize
  );

  const hasSufficient = stats.hasSufficientEvidence;
  const meanDiff = stats.differenceMean;
  const isDifferent = meanDiff !== null && Math.abs(meanDiff) > 0.001;

  let status: RootCauseHypothesis['status'] = 'no_significant_difference';
  if (!hasSufficient) {
    status = 'insufficient_sample';
  } else if (isDifferent && (stats.pValue === null || stats.pValue <= (options.significanceLevel ?? 0.05))) {
    status = 'sufficient_evidence';
  }

  const diffText =
    meanDiff !== null && meanDiff > 0
      ? `${meanDiff} min higher`
      : meanDiff !== null && meanDiff < 0
        ? `${Math.abs(meanDiff)} min lower`
        : 'equivalent to';

  const sourceCases = deviatingCases.map((c) => c.caseId).sort();
  const activityNames = Array.from(
    new Set(deviatingCases.flatMap((c) => c.path))
  ).sort();
  const evidenceIds = Array.from(
    new Set(deviatingCases.flatMap((c) => c.evidenceIds))
  ).sort();

  return [
    {
      id: 'HYP-ROUTE-DEVIATION-IMPACT',
      title: 'Route Deviation and Procedural Bypass Impact',
      category: 'route_deviation',
      status,
      observedFinding: `Cases exhibiting non-standard route sequences or procedural bypass flags (N = ${stats.delayedSampleSize}) demonstrated an average elapsed time of ${stats.delayedCohortMean ?? 'N/A'} min compared to ${stats.baselineCohortMean ?? 'N/A'} min for standard conforming cases (N = ${stats.baselineSampleSize}), an observed difference of ${diffText}.`,
      supportingStatistics: stats,
      hypothesis: `Divergence from standard operating procedures correlates with extended resolution times. Non-standard paths may involve manual ad-hoc handling and asynchronous escalations.`,
      limitation: `Non-conformance correlation does not demonstrate that deviations cause delay. Unusual cases with unforeseen regulatory or technical constraints may inherently necessitate custom routing.`,
      recommendedHumanInvestigation: `Review deviation justifications and audit exception logging on cases flagged with route deviations to verify whether standard operating procedures require formal amendments.`,
      sourceCaseIds: sourceCases,
      activityNames,
      evidenceIds,
    },
  ];
}
