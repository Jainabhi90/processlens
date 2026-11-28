import type { CaseResult, CaseInput, Event } from '../../contracts';
import type {
  CohortComparison,
  RootCauseHypothesis,
  InvestigationOptions,
} from './types';
import {
  cleanDurations,
  calculateMean,
  calculateMedian,
  compareCohortMetrics,
} from './statistics';
import { calculatePercentile } from '../analytics';

export type CohortDimension =
  | 'priority'
  | 'complexity'
  | 'department'
  | 'site'
  | 'channel';

export interface CaseCohortMetadata {
  caseId: string;
  priority: string;
  complexity: string;
  department: string;
  site: string;
  channel: string;
}

/**
 * Safely extracts cohort dimensions for each case, preserving 'Unknown' for missing values.
 */
export function extractAllCaseMetadata(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  events: Event[] = []
): Map<string, CaseCohortMetadata> {
  const inputMap = new Map<string, CaseInput>();
  for (const ci of caseInputs) {
    inputMap.set(ci.caseId, ci);
  }

  const deptMap = new Map<string, string>();
  for (const ev of events) {
    if (!deptMap.has(ev.caseId) && ev.department && ev.department.trim().length > 0) {
      deptMap.set(ev.caseId, ev.department.trim());
    }
  }

  const result = new Map<string, CaseCohortMetadata>();

  for (const c of cases) {
    const ci = inputMap.get(c.caseId);
    const meta: CaseCohortMetadata = {
      caseId: c.caseId,
      priority: ci?.priority && ci.priority.trim().length > 0 ? ci.priority.trim() : 'Unknown',
      complexity: ci?.complexity && ci.complexity.trim().length > 0 ? ci.complexity.trim() : 'Unknown',
      department: deptMap.get(c.caseId) || 'Unknown',
      site: ci?.site && ci.site.trim().length > 0 ? ci.site.trim() : 'Unknown',
      channel: ci?.channel && ci.channel.trim().length > 0 ? ci.channel.trim() : 'Unknown',
    };
    result.set(c.caseId, meta);
  }

  return result;
}

/**
 * Classifies cases into delayed vs baseline cohorts using valid elapsed timing metrics.
 * Preserves null and unknown semantics.
 */
export function classifyCaseDelays(
  cases: CaseResult[],
  options: InvestigationOptions = {}
): {
  delayedCases: CaseResult[];
  baselineCases: CaseResult[];
  unknownCases: CaseResult[];
  delayThresholdMin: number | null;
} {
  const validElapsed = cleanDurations(cases.map((c) => c.elapsedMin));
  let threshold: number | null = null;

  if (typeof options.explicitDelayThresholdMin === 'number' && options.explicitDelayThresholdMin >= 0) {
    threshold = options.explicitDelayThresholdMin;
  } else if (validElapsed.length > 0) {
    const sorted = [...validElapsed].sort((a, b) => a - b);
    const p = options.delayThresholdPercentile ?? 75;
    threshold = calculatePercentile(sorted, p);
  }

  const delayedCases: CaseResult[] = [];
  const baselineCases: CaseResult[] = [];
  const unknownCases: CaseResult[] = [];

  for (const c of cases) {
    if (typeof c.elapsedMin !== 'number' || !Number.isFinite(c.elapsedMin) || c.elapsedMin < 0) {
      unknownCases.push(c);
    } else if (threshold !== null && c.elapsedMin > threshold) {
      delayedCases.push(c);
    } else {
      baselineCases.push(c);
    }
  }

  return {
    delayedCases,
    baselineCases,
    unknownCases,
    delayThresholdMin: threshold,
  };
}

/**
 * Compares delayed vs baseline cases across cohorts (priority, complexity, department, site, channel).
 */
export function analyzeCohortComparisons(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  events: Event[] = [],
  options: InvestigationOptions = {}
): {
  cohortComparisons: CohortComparison[];
  hypotheses: RootCauseHypothesis[];
} {
  const minSampleSize = options.minSampleSize ?? 5;
  const metaMap = extractAllCaseMetadata(cases, caseInputs, events);
  const { delayedCases, delayThresholdMin } = classifyCaseDelays(cases, options);

  const delayedSet = new Set(delayedCases.map((c) => c.caseId));
  const dimensions: CohortDimension[] = [
    'priority',
    'complexity',
    'department',
    'site',
    'channel',
  ];

  const cohortComparisons: CohortComparison[] = [];
  const hypotheses: RootCauseHypothesis[] = [];

  for (const dim of dimensions) {
    const groupMap = new Map<string, CaseResult[]>();
    for (const c of cases) {
      const meta = metaMap.get(c.caseId);
      const val = meta ? meta[dim] : 'Unknown';
      const list = groupMap.get(val) ?? [];
      list.push(c);
      groupMap.set(val, list);
    }

    for (const [groupKey, groupCases] of groupMap.entries()) {
      const groupDelayed = groupCases.filter((c) => delayedSet.has(c.caseId));
      const groupElapsed = cleanDurations(groupCases.map((c) => c.elapsedMin));
      const otherCases = cases.filter((c) => {
        const m = metaMap.get(c.caseId);
        return m ? m[dim] !== groupKey : true;
      });
      const otherElapsed = cleanDurations(otherCases.map((c) => c.elapsedMin));

      const stats = compareCohortMetrics(
        `Elapsed Time (min) - ${dim}: ${groupKey}`,
        groupElapsed,
        otherElapsed,
        minSampleSize
      );

      const groupHypotheses: RootCauseHypothesis[] = [];

      const hasSufficient = stats.hasSufficientEvidence;
      const meanDiff = stats.differenceMean;
      const isDifferent = meanDiff !== null && Math.abs(meanDiff) > 0.001;

      let status: RootCauseHypothesis['status'] = 'no_significant_difference';
      if (!hasSufficient) {
        status = 'insufficient_sample';
      } else if (isDifferent && (stats.pValue === null || stats.pValue <= (options.significanceLevel ?? 0.05))) {
        status = 'sufficient_evidence';
      }

      const sourceCases = groupCases.map((c) => c.caseId).sort();
      const activityNames = Array.from(
        new Set(groupCases.flatMap((c) => c.path))
      ).sort();
      const evidenceIds = Array.from(
        new Set(groupCases.flatMap((c) => c.evidenceIds))
      ).sort();

      const diffDescription =
        meanDiff !== null && meanDiff > 0
          ? `${meanDiff} min higher`
          : meanDiff !== null && meanDiff < 0
            ? `${Math.abs(meanDiff)} min lower`
            : meanDiff === null ? 'not measurable' : '0 min';

      const hypothesisItem: RootCauseHypothesis = {
        id: `HYP-COHORT-${dim.toUpperCase()}-${groupKey.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`,
        title: `${dim.charAt(0).toUpperCase() + dim.slice(1)} Cohort Duration Analysis: "${groupKey}"`,
        category: 'cohort_delay',
        status,
        observedFinding: `Cohort "${groupKey}" (N = ${stats.delayedSampleSize}) demonstrated an average elapsed duration of ${stats.delayedCohortMean ?? 'N/A'} min compared to ${stats.baselineCohortMean ?? 'N/A'} min across other cohorts (N = ${stats.baselineSampleSize}), an observed difference of ${diffDescription} (median: ${stats.delayedCohortMedian ?? 'N/A'} min vs ${stats.baselineCohortMedian ?? 'N/A'} min; delay threshold: ${delayThresholdMin ?? 'N/A'} min).`,
        supportingStatistics: stats,
        hypothesis: !hasSufficient
          ? `There is insufficient comparison evidence to establish a duration difference for ${dim} "${groupKey}".`
          : status !== 'sufficient_evidence'
            ? `The observed duration difference for ${dim} "${groupKey}" does not meet the configured statistical threshold.`
            : `Cases associated with ${dim} "${groupKey}" have ${meanDiff !== null && meanDiff < 0 ? 'shorter' : 'longer'} observed elapsed durations than the comparison cohort. This association does not establish its cause.`,
        limitation: `Observed timing variance does not establish causality. Confounding variables such as varying client complexity, seasonal volume fluctuations, or external regulatory checks may account for the duration disparity. No individual operator or worker performance conclusions are drawn.`,
        recommendedHumanInvestigation: !hasSufficient
          ? `Collect more comparable cases before drawing a conclusion about ${dim} "${groupKey}".`
          : `Review process paths and case attributes for ${dim} "${groupKey}" to understand the observed difference before making operational changes.`,
        sourceCaseIds: sourceCases,
        activityNames,
        evidenceIds,
      };

      groupHypotheses.push(hypothesisItem);
      hypotheses.push(hypothesisItem);

      cohortComparisons.push({
        dimension: dim,
        groupKey,
        totalCases: groupCases.length,
        delayedCasesCount: groupDelayed.length,
        meanElapsedMin: calculateMean(groupElapsed),
        medianElapsedMin: calculateMedian(groupElapsed),
        hypotheses: groupHypotheses,
      });
    }
  }

  cohortComparisons.sort((a, b) => {
    if (a.dimension !== b.dimension) return a.dimension.localeCompare(b.dimension);
    return b.totalCases - a.totalCases;
  });

  return {
    cohortComparisons,
    hypotheses,
  };
}
