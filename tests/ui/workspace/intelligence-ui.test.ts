import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RootCauseInvestigationView } from '../../../src/components/intelligence/root-cause';
import { RiskWarningsPanel } from '../../../src/components/intelligence/prediction';
import { ReplayDashboard } from '../../../src/components/intelligence/replay';
import ReplayPage from '../../../src/app/(workspace)/replay/page';
import IntelligencePage from '../../../src/app/(workspace)/intelligence/page';
import { WorkspaceDatasetProvider } from '../../../src/components/workspace/navigation/DatasetContext';
import type { RootCauseInvestigationSummary } from '../../../src/intelligence/root-cause';
import type { PredictiveRiskAssessment } from '../../../src/intelligence/prediction';
import type { ReplayTimelineItem, ReplayStateSnapshot } from '../../../src/intelligence/replay';

describe('RootCauseInvestigationView Component', () => {
  const mockSummary: RootCauseInvestigationSummary = {
    totalCasesAnalyzed: 100,
    delayedCasesCount: 25,
    baselineCasesCount: 75,
    delayThresholdMin: 45.5,
    insufficientEvidenceCount: 0,
    hypotheses: [
      {
        id: 'hyp-01',
        title: 'Supplier Selection Approval Bottleneck',
        category: 'department_handoff',
        status: 'sufficient_evidence',
        observedFinding: 'Cases requiring Finance to Procurement handoff experience 3.5x average queue wait.',
        supportingStatistics: {
          metricName: 'handoff_wait',
          delayedCohortMean: 62.4,
          baselineCohortMean: 17.8,
          delayedCohortMedian: 55.0,
          baselineCohortMedian: 15.0,
          differenceMean: 44.6,
          ratioMean: 3.5,
          delayedSampleSize: 25,
          baselineSampleSize: 75,
          minSampleSizeRequired: 5,
          hasSufficientEvidence: true,
          pValue: 0.002,
          effectSize: 1.4,
        },
        hypothesis: 'Cross-departmental queue handoff between Finance and Procurement introduces idle latency.',
        limitation: 'Observational data only; does not isolate individual reviewer availability.',
        recommendedHumanInvestigation: 'Inspect ticket handoff queues in Procurement SLA dashboards.',
        sourceCaseIds: ['C-101', 'C-102', 'C-103'],
        activityNames: ['Budget review', 'Supplier selection'],
        evidenceIds: ['EV-1', 'EV-2'],
      },
    ],
    handoffReport: {
      totalHandoffs: 42,
      casesWithHandoffsCount: 30,
      casesWithoutHandoffsCount: 70,
      handoffsByPair: [
        {
          fromDepartment: 'Finance',
          toDepartment: 'Procurement',
          transitionCount: 15,
          caseCount: 12,
          caseIds: ['C-101', 'C-102'],
          averageWaitMin: 45.2,
          medianWaitMin: 38.0,
          evidenceIds: ['EV-1'],
        },
      ],
      meanWaitWithHandoffs: 42.0,
      meanWaitWithoutHandoffs: 14.5,
      reworkRateWithHandoffs: 12.5,
      reworkRateWithoutHandoffs: 2.1,
      deviationRateWithHandoffs: 8.0,
      deviationRateWithoutHandoffs: 1.0,
    },
    cohortComparisons: [
      {
        dimension: 'priority',
        groupKey: 'High',
        totalCases: 40,
        delayedCasesCount: 15,
        meanElapsedMin: 58.2,
        medianElapsedMin: 50.0,
        hypotheses: [],
      },
    ],
  };

  it('renders summary cards with exact case metrics and delay threshold', () => {
    const html = renderToStaticMarkup(
      createElement(RootCauseInvestigationView, { summary: mockSummary, datasetLabel: 'Test DS' })
    );

    expect(html).toContain('Cases Analyzed');
    expect(html).toContain('100');
    expect(html).toContain('Delayed Cohort');
    expect(html).toContain('25');
    expect(html).toContain('45.5 min');
    expect(html).toContain('Baseline Cohort');
    expect(html).toContain('75');
  });

  it('renders mandatory observational limitation statement', () => {
    const html = renderToStaticMarkup(
      createElement(RootCauseInvestigationView, { summary: mockSummary })
    );

    expect(html).toContain('Observational Root-Cause Principles');
    expect(html).toContain('Statistical correlation does not establish individual fault or operational causality');
  });

  it('renders hypothesis card with observed finding, statistics, and recommended action', () => {
    const html = renderToStaticMarkup(
      createElement(RootCauseInvestigationView, { summary: mockSummary })
    );

    expect(html).toContain('Supplier Selection Approval Bottleneck');
    expect(html).toContain('Sufficient Evidence');
    expect(html).toContain('Department Handoff');
    expect(html).toContain('Finding:');
    expect(html).toContain('3.5x average queue wait');
    expect(html).toContain('62.4 min');
    expect(html).toContain('17.8 min');
    expect(html).toContain('Recommended Action:');
    expect(html).toContain('Inspect ticket handoff queues in Procurement SLA dashboards.');
  });

  it('renders department handoff analysis table and cohort delay comparison table', () => {
    const html = renderToStaticMarkup(
      createElement(RootCauseInvestigationView, { summary: mockSummary })
    );

    expect(html).toContain('Inter-Department Handoff Analysis');
    expect(html).toContain('Finance');
    expect(html).toContain('Procurement');
    expect(html).toContain('45.2 min');
    expect(html).toContain('Cohort Delay Distribution');
    expect(html).toContain('High');
    expect(html).toContain('58.2 min');
  });
});

describe('RiskWarningsPanel Component', () => {
  const mockAssessments: PredictiveRiskAssessment[] = [
    {
      caseId: 'CASE-009',
      asOfMs: Date.UTC(2026, 0, 1, 12, 0),
      caseState: 'processing',
      currentActivity: 'Supplier evaluation',
      observedElapsedMs: 180 * 60 * 1000,
      observedWaitMs: 120 * 60 * 1000,
      observedActiveDurationMs: 60 * 60 * 1000,
      riskLevel: 'critical',
      basis: 'Observed wait duration (120 min) exceeds historical cohort p90 threshold (75 min).',
      cohort: {
        matchingStrategy: 'exact',
        sampleSize: 34,
        matchingCriteria: {
          activity: 'Supplier evaluation',
          priority: 'High',
          complexity: 'Complex',
        },
      },
      thresholds: {
        medianWaitMs: 30 * 60 * 1000,
        p90WaitMs: 75 * 60 * 1000,
        medianElapsedMs: 90 * 60 * 1000,
        p90ElapsedMs: 140 * 60 * 1000,
      },
      controlRisk: {
        status: 'confirmed_violation',
        missingMandatoryActivities: ['Budget approval'],
        details: 'Mandatory checkpoint Budget approval has been bypassed.',
      },
      evidenceIds: ['EV-901', 'EV-902'],
      limitations: ['Historical statistical correlation only; does not claim causality.'],
    },
  ];

  it('renders KPI metric summary tiles', () => {
    const html = renderToStaticMarkup(
      createElement(RiskWarningsPanel, { assessments: mockAssessments })
    );

    expect(html).toContain('Cases Assessed');
    expect(html).toContain('Critical / High Risk');
    expect(html).toContain('Control Violations / Gaps');
    expect(html).toContain('1');
  });

  it('renders Chapter 26 observational risk notice', () => {
    const html = renderToStaticMarkup(
      createElement(RiskWarningsPanel, { assessments: mockAssessments })
    );

    expect(html).toContain('Predictive Risk Notice (Chapter 26)');
    expect(html).toContain('strictly observational and intended for proactive queue mitigation');
  });

  it('renders critical risk case card with observed vs p90 metrics and control alerts', () => {
    const html = renderToStaticMarkup(
      createElement(RiskWarningsPanel, { assessments: mockAssessments })
    );

    expect(html).toContain('CASE-009');
    expect(html).toContain('CRITICAL RISK');
    expect(html).toContain('Supplier evaluation');
    expect(html).toContain('120 min');
    expect(html).toContain('75 min');
    expect(html).toContain('Control Compliance Alert: Confirmed Violation');
    expect(html).toContain('Missing Checkpoints: Budget approval');
  });
});

describe('ReplayDashboard Component', () => {
  const mockTimeline: ReplayTimelineItem[] = [
    {
      id: 'open-C1',
      caseId: 'C1',
      tsMs: Date.UTC(2026, 0, 1, 4, 30), // 10:00:00 IST
      type: 'case_opened',
    },
    {
      id: 'ev-1',
      caseId: 'C1',
      tsMs: Date.UTC(2026, 0, 1, 5, 0), // 10:30:00 IST
      type: 'lifecycle_event',
      lifecycle: 'Start',
      activity: 'Review',
      stepInstance: 'Review-1',
    },
  ];

  const mockSnapshot: ReplayStateSnapshot = {
    datasetId: 'ds-test',
    cursorMs: Date.UTC(2026, 0, 1, 5, 0),
    minTsMs: Date.UTC(2026, 0, 1, 4, 30),
    maxTsMs: Date.UTC(2026, 0, 1, 6, 0),
    totalEventsCount: 2,
    processedEventsCount: 2,
    activeCasesCount: 1,
    queuedCasesCount: 0,
    completedCasesCount: 0,
    unknownCasesCount: 0,
    cases: {
      C1: {
        caseId: 'C1',
        state: 'active',
        openedAtMs: Date.UTC(2026, 0, 1, 4, 30),
        currentActivity: 'Review',
        observedElapsedMs: 30 * 60 * 1000,
        observedWaitMs: 0,
        observedActiveDurationMs: 30 * 60 * 1000,
        completedActivities: [],
        evidenceIds: ['ev-1'],
      },
    },
    evidenceIds: ['ev-1'],
  };

  it('renders historical clock formatted in Asia/Kolkata (IST)', () => {
    const html = renderToStaticMarkup(
      createElement(ReplayDashboard, {
        datasetId: 'ds-test',
        initialTimeline: mockTimeline,
        initialSnapshot: mockSnapshot,
      })
    );

    expect(html).toContain('Historical Replay Clock (Asia/Kolkata)');
    expect(html).toContain('IST');
    expect(html).toContain('2026');
  });

  it('renders replay controls: Play/Pause, Reset, Steps, Seek slider, Speed selector', () => {
    const html = renderToStaticMarkup(
      createElement(ReplayDashboard, {
        datasetId: 'ds-test',
        initialTimeline: mockTimeline,
        initialSnapshot: mockSnapshot,
      })
    );

    expect(html).toContain('Play');
    expect(html).toContain('Reset');
    expect(html).toContain('- Step');
    expect(html).toContain('+ Step');
    expect(html).toContain('1x');
    expect(html).toContain('2x');
    expect(html).toContain('5x');
    expect(html).toContain('10x');
    expect(html).toContain('type="range"');
  });

  it('renders active cases table and recent events stream at cursor', () => {
    const html = renderToStaticMarkup(
      createElement(ReplayDashboard, {
        datasetId: 'ds-test',
        initialTimeline: mockTimeline,
        initialSnapshot: mockSnapshot,
      })
    );

    expect(html).toContain('Active &amp; Queued Cases (1)');
    expect(html).toContain('C1');
    expect(html).toContain('Review');
    expect(html).toContain('Historical Event Feed');
  });
});

describe('ReplayPage and Workspace Context Integration', () => {
  it('renders honest empty prompt when no dataset is selected', () => {
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(ReplayPage)
      )
    );

    expect(html).toContain('No Active Dataset Selected');
    expect(html).toContain('Select or import a dataset from the sidebar navigation');
  });

  it('renders unavailable notice when workspace dataset status is unavailable', () => {
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'unavailable', options: [] } },
        createElement(ReplayPage)
      )
    );

    expect(html).toContain('Workspace dataset services are currently unavailable');
  });
});

describe('IntelligencePage Component', () => {
  it('renders cohort filter bar and all intelligence tabs', () => {
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(IntelligencePage)
      )
    );

    expect(html).toContain('Process Intelligence &amp; Optimization');
    // Filter controls
    expect(html).toContain('Cohort Filters (Canonical AR-03 / Chapter 33)');
    expect(html).toContain('Status');
    expect(html).toContain('Priority');
    expect(html).toContain('Complexity');
    expect(html).toContain('Site');
    expect(html).toContain('Channel');
    expect(html).toContain('Search Case ID');

    // Navigation Tabs
    expect(html).toContain('Bottlenecks &amp; Timing');
    expect(html).toContain('Route Optimization &amp; Alternatives');
    expect(html).toContain('Root Cause Investigation');
    expect(html).toContain('Predictive Risk Warnings');
  });
});
