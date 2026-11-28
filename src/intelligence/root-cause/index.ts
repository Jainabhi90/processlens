import type { CaseResult, CaseInput, Event, SOPStep } from '../../contracts';
import type {
  RootCauseInvestigationSummary,
  RootCauseHypothesis,
  InvestigationOptions,
} from './types';
import { analyzeDepartmentHandoffs } from './handoffs';
import { analyzeCohortComparisons, classifyCaseDelays } from './cohorts';
import {
  analyzeReworkBottlenecks,
  analyzeRouteDeviationImpact,
} from './rework-deviation';

export * from './types';
export * from './statistics';
export * from './handoffs';
export * from './cohorts';
export * from './rework-deviation';

/**
 * Master Root Cause Investigation entrypoint (AR-03).
 *
 * Consumes canonical CaseResult[], CaseInput[], Event[], and SOPStep[].
 * Evaluates observed delays, compares cohorts, evaluates department handoffs,
 * detects rework and deviations, and produces evidence-backed non-causal hypotheses.
 */
export function investigateRootCauses(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  events: Event[] = [],
  sopSteps: SOPStep[] = [],
  options: InvestigationOptions = {}
): RootCauseInvestigationSummary {
  if (!cases || cases.length === 0) {
    return {
      totalCasesAnalyzed: 0,
      delayedCasesCount: 0,
      baselineCasesCount: 0,
      delayThresholdMin: null,
      hypotheses: [],
      insufficientEvidenceCount: 0,
      handoffReport: {
        totalHandoffs: 0,
        casesWithHandoffsCount: 0,
        casesWithoutHandoffsCount: 0,
        handoffsByPair: [],
        meanWaitWithHandoffs: null,
        meanWaitWithoutHandoffs: null,
        reworkRateWithHandoffs: 0,
        reworkRateWithoutHandoffs: 0,
        deviationRateWithHandoffs: 0,
        deviationRateWithoutHandoffs: 0,
      },
      cohortComparisons: [],
    };
  }

  const { delayedCases, baselineCases, delayThresholdMin } = classifyCaseDelays(
    cases,
    options
  );

  // 1. Department handoff analysis
  const handoffAnalysis = analyzeDepartmentHandoffs(
    cases,
    events,
    sopSteps,
    options.minSampleSize ?? 5
  );

  // 2. Cohort comparisons (priority, complexity, department, site, channel)
  const cohortAnalysis = analyzeCohortComparisons(
    cases,
    caseInputs,
    events,
    options
  );

  // 3. Rework bottleneck analysis
  const reworkHypotheses = analyzeReworkBottlenecks(cases, options);

  // 4. Route deviation impact
  const deviationHypotheses = analyzeRouteDeviationImpact(
    cases,
    sopSteps,
    options
  );

  // Combine and sort all hypotheses
  const allHypotheses: RootCauseHypothesis[] = [
    ...handoffAnalysis.hypotheses,
    ...cohortAnalysis.hypotheses,
    ...reworkHypotheses,
    ...deviationHypotheses,
  ];

  // Prioritize hypotheses: sufficient evidence first, then largest sample size
  allHypotheses.sort((a, b) => {
    const statusOrder = {
      sufficient_evidence: 0,
      insufficient_sample: 1,
      no_significant_difference: 2,
    };
    const orderA = statusOrder[a.status];
    const orderB = statusOrder[b.status];
    if (orderA !== orderB) return orderA - orderB;

    const nA = a.supportingStatistics.delayedSampleSize;
    const nB = b.supportingStatistics.delayedSampleSize;
    return nB - nA;
  });

  const insufficientCount = allHypotheses.filter(
    (h) => h.status === 'insufficient_sample'
  ).length;

  return {
    totalCasesAnalyzed: cases.length,
    delayedCasesCount: delayedCases.length,
    baselineCasesCount: baselineCases.length,
    delayThresholdMin,
    hypotheses: allHypotheses,
    insufficientEvidenceCount: insufficientCount,
    handoffReport: handoffAnalysis.report,
    cohortComparisons: cohortAnalysis.cohortComparisons,
  };
}
