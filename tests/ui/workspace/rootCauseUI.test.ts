import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RootCauseViewer } from '../../../src/components/intelligence/root-cause';
import type { RootCauseInvestigationSummary } from '../../../src/intelligence/root-cause/types';

describe('AR-03: Root Cause UI Component Integration', () => {
  const sampleSummary: RootCauseInvestigationSummary = {
    totalCasesAnalyzed: 100,
    delayedCasesCount: 25,
    baselineCasesCount: 75,
    delayThresholdMin: 45.5,
    insufficientEvidenceCount: 1,
    hypotheses: [
      {
        id: 'hyp-handoff-1',
        title: 'Operations to Quality Handoff Wait Delay',
        category: 'department_handoff',
        status: 'sufficient_evidence',
        observedFinding: 'Cases with handoff from Operations to Quality exhibit mean waiting duration of 32.5 min (n=18) compared to 12.0 min (n=57) for cases without handoff.',
        supportingStatistics: {
          metricName: 'Inter-department wait duration',
          delayedCohortMean: 32.5,
          baselineCohortMean: 12.0,
          delayedCohortMedian: 28.0,
          baselineCohortMedian: 10.0,
          differenceMean: 20.5,
          ratioMean: 2.7,
          delayedSampleSize: 18,
          baselineSampleSize: 57,
          minSampleSizeRequired: 5,
          hasSufficientEvidence: true,
          pValue: 0.002,
          effectSize: 1.15,
        },
        hypothesis: 'Cross-functional batching or queue handoff latency between Operations and Quality may contribute to overall case duration.',
        limitation: 'Timing correlation only; does not establish causality or actor responsibility.',
        recommendedHumanInvestigation: 'Inspect queue handover protocols and batching intervals between Operations and Quality.',
        sourceCaseIds: ['C-101', 'C-102', 'C-103'],
        activityNames: ['Operations Review', 'Quality Inspection'],
        evidenceIds: ['ev-1', 'ev-2'],
      },
      {
        id: 'hyp-sparse-1',
        title: 'Small Cohort Exploratory Finding',
        category: 'cohort_delay',
        status: 'insufficient_sample',
        observedFinding: 'High priority cases at Site B observed with elevated mean wait (n=3).',
        supportingStatistics: {
          metricName: 'Elapsed duration',
          delayedCohortMean: 60.0,
          baselineCohortMean: 20.0,
          delayedCohortMedian: 55.0,
          baselineCohortMedian: 18.0,
          differenceMean: 40.0,
          ratioMean: 3.0,
          delayedSampleSize: 3,
          baselineSampleSize: 70,
          minSampleSizeRequired: 5,
          hasSufficientEvidence: false,
          pValue: null,
          effectSize: null,
        },
        hypothesis: 'Exploratory delay pattern observed; cohort sample size is below minimum threshold.',
        limitation: 'Sample size (n=3) is below minimum threshold of 5; statistical risk cannot be asserted.',
        recommendedHumanInvestigation: 'Gather more case observations before taking process remediation action.',
        sourceCaseIds: ['C-201', 'C-202', 'C-203'],
        activityNames: ['Dispatch'],
        evidenceIds: ['ev-3', 'ev-4'],
      },
    ],
    handoffReport: {
      totalHandoffs: 42,
      casesWithHandoffsCount: 30,
      casesWithoutHandoffsCount: 70,
      meanWaitWithHandoffs: 32.5,
      meanWaitWithoutHandoffs: 12.0,
      reworkRateWithHandoffs: 15.0,
      reworkRateWithoutHandoffs: 4.0,
      deviationRateWithHandoffs: 10.0,
      deviationRateWithoutHandoffs: 2.0,
      handoffsByPair: [
        {
          fromDepartment: 'Operations',
          toDepartment: 'Quality',
          transitionCount: 25,
          caseCount: 18,
          caseIds: ['C-101', 'C-102'],
          averageWaitMin: 32.5,
          medianWaitMin: 28.0,
          evidenceIds: ['ev-1', 'ev-2'],
        },
      ],
    },
    cohortComparisons: [],
  };

  it('renders root cause summary header with sample sizes and cautious methodology notice', () => {
    const html = renderToStaticMarkup(createElement(RootCauseViewer, { summary: sampleSummary }));
    expect(html).toContain('Root Cause Delay &amp; Cohort Investigation');
    expect(html).toContain('Analyzed Cases');
    expect(html).toContain('100');
    expect(html).toContain('Non-Causal Methodology Notice');
    expect(html).toContain('No causal assertions or individual employee performance inferences');
  });

  it('renders empirical observed finding separate from non-causal hypothesis', () => {
    const html = renderToStaticMarkup(createElement(RootCauseViewer, { summary: sampleSummary }));
    expect(html).toContain('1. Observed Finding (Empirical Measurement)');
    expect(html).toContain('Operations to Quality exhibit mean waiting duration of 32.5 min');
    expect(html).toContain('2. Cautious Hypothesis (Correlation ≠ Causality)');
    expect(html).toContain('Cross-functional batching or queue handoff latency');
  });

  it('renders supporting statistics, limitations, and human investigation recommendations', () => {
    const html = renderToStaticMarkup(createElement(RootCauseViewer, { summary: sampleSummary }));
    expect(html).toContain('3. Supporting Statistics');
    expect(html).toContain('Delayed Mean:');
    expect(html).toContain('32.5 min');
    expect(html).toContain('4. Methodology Limitations:');
    expect(html).toContain('Timing correlation only');
    expect(html).toContain('5. Recommended Human Investigation:');
    expect(html).toContain('Inspect queue handover protocols');
  });

  it('renders sample size guard warning when cohorts are insufficient', () => {
    const html = renderToStaticMarkup(createElement(RootCauseViewer, { summary: sampleSummary }));
    expect(html).toContain('Sample Size Guard:');
    expect(html).toContain('Insufficient Evidence (Small Cohort)');
    expect(html).toContain('below the minimum threshold (n &lt; 5)');
  });

  it('renders department cross-handoff dynamics matrix', () => {
    const html = renderToStaticMarkup(createElement(RootCauseViewer, { summary: sampleSummary }));
    expect(html).toContain('Department Handoff Dynamics');
    expect(html).toContain('Operations');
    expect(html).toContain('Quality');
    expect(html).toContain('Total Handoffs');
  });

  it('handles empty root-cause summary gracefully', () => {
    const emptySummary: RootCauseInvestigationSummary = {
      totalCasesAnalyzed: 0,
      delayedCasesCount: 0,
      baselineCasesCount: 0,
      delayThresholdMin: null,
      insufficientEvidenceCount: 0,
      hypotheses: [],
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

    const html = renderToStaticMarkup(createElement(RootCauseViewer, { summary: emptySummary }));
    expect(html).toContain('No Root Cause Data Available');
  });
});
