import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ExecutiveDashboardView,
  type ExecutiveDashboardPayload,
  formatExecutiveCount,
  formatExecutiveMinutes,
  formatExecutivePercent,
} from '../../../src/components/executive';

function renderDashboard(props: Parameters<typeof ExecutiveDashboardView>[0]): string {
  return renderToStaticMarkup(createElement(ExecutiveDashboardView, props));
}

const mockPayload: ExecutiveDashboardPayload = {
  datasetId: 'ds-p2p',
  datasetName: 'Procure to Pay 2026',
  scenario: 'procurement',
  cohortFilters: {},
  health: {
    overallScore: 82,
    statusTone: 'success',
    statusLabel: 'Good',
    totalCases: 125,
    completedCases: 119,
    inProgressCases: 6,
    conformantCases: 91,
    conformanceRatePercent: 72.8,
    casesWithMandatoryGaps: 4,
    mandatoryControlIntegrityPercent: 96.8,
    medianCycleTimeMin: 1073,
    p90CycleTimeMin: 1800,
    onTimeCompletionRatePercent: 88.2,
    flowEfficiencyPercent: 24.5,
    frictionRatio: 3.08,
    auditTrail: {
      overallFormula: '0.40 * Compliance + 0.35 * SLA + 0.25 * FlowEfficiency',
      factors: [
        {
          name: 'Compliance Integrity',
          weightPercent: 40,
          score: 84.8,
          formula: '0.5 * Conformance + 0.5 * MandatoryIntegrity',
          numerator: 91,
          denominator: 125,
          unit: '%',
          description: '91 of 125 cases strictly conformant.',
        },
      ],
      dataQualityNotes: ['Zero fabrication: derived from event logs.'],
    },
  },
  complianceFindings: [
    {
      id: 'F1',
      ruleId: 'POL-01',
      title: 'Missing Mandatory Approval Gate',
      description: 'Cases completed without required supervisor sign-off.',
      category: 'mandatory_gaps',
      severity: 'critical',
      affectedCasesCount: 4,
      caseIds: ['CASE-10', 'CASE-11', 'CASE-12', 'CASE-13'],
      recommendedControlRemedy: 'Enforce pre-transition check in ERP.',
    },
  ],
  bottlenecks: [
    {
      activity: 'Payment approval',
      rank: 1,
      meanWaitMin: 177.4,
      meanProcessMin: 18.2,
      cumulativeWaitHours: 405.1,
      p90WaitMin: 280,
      sampleCount: 120,
      frictionRatio: 9.7,
      rootCauseHighlight: 'Wait exceeds processing by 9.7x',
      caseIds: ['CASE-01', 'CASE-02'],
    },
  ],
  risks: [
    {
      caseId: 'CASE-99',
      priority: 'High',
      complexity: 'High',
      status: 'In progress',
      openedAtMs: 1700000000000,
      breachProbability: 0.85,
      primaryRiskFactor: 'Active duration exceeds 90th percentile threshold',
      severity: 'critical',
      recommendedIntervention: 'Immediate supervisor escalations.',
    },
  ],
  opportunities: [
    {
      id: 'OPT-1',
      priorityRank: 'P1',
      title: 'Compress Queue Latency at Payment Approval',
      category: 'Bottleneck Elimination',
      description: 'Targeted queue reduction of 35% at primary bottleneck.',
      estimatedCycleTimeReductionMin: 62.1,
      percentageReduction: 5.8,
      affectedCasesCount: 120,
      eligibleCaseIds: ['CASE-01', 'CASE-02'],
      feasibility: 'High',
      riskLevel: 'Low',
    },
  ],
  actions: [
    {
      id: 'ACT-1',
      actionTitle: 'Deploy SLA Auto-Escalation at Payment Approval',
      executiveRationale: 'Payment approval generates 405.1 hours of wait time.',
      operationalOwner: 'Procurement & Accounts Payable Operations',
      urgency: 'Immediate',
      evidenceAnchors: [
        { label: 'Activity', value: 'Payment approval' },
        { label: 'Cumulative Impact', value: '405.1 hours' },
      ],
      expectedImpact: 'Up to 62 min reduction in overall turnaround.',
    },
  ],
  simulations: [
    {
      id: 'SIM-1',
      title: '25% Wait Reduction',
      description: 'Targeted 25% queue compression at Payment approval.',
      interventionActivity: 'Payment approval',
      reductionFraction: 0.25,
      baselineMedianMin: 1073,
      projectedMedianMin: 1028.6,
      medianSavedMin: 44.4,
      percentImprovement: 4.1,
      affectedCasesCount: 120,
      isValid: true,
    },
  ],
};

const initialFilters = {
  status: '',
  priority: '',
  complexity: '',
  site: '',
  channel: '',
  q: '',
};

describe('ExecutiveDashboardView UI Component', () => {
  it('renders loading state cleanly when loading', () => {
    const html = renderDashboard({
      data: null,
      loading: true,
      error: null,
      filters: initialFilters,
      onFilterChange: vi.fn(),
      onResetFilters: vi.fn(),
    });

    expect(html).toContain('Loading Executive Intelligence dashboard...');
  });

  it('renders error state when error is provided', () => {
    const html = renderDashboard({
      data: null,
      loading: false,
      error: 'Dataset could not be loaded from database.',
      filters: initialFilters,
      onFilterChange: vi.fn(),
      onResetFilters: vi.fn(),
      onRetry: vi.fn(),
    });

    expect(html).toContain('Executive Intelligence Unavailable');
    expect(html).toContain('Dataset could not be loaded from database.');
  });

  it('renders empty state when data is null and not loading', () => {
    const html = renderDashboard({
      data: null,
      loading: false,
      error: null,
      filters: initialFilters,
      onFilterChange: vi.fn(),
      onResetFilters: vi.fn(),
    });

    expect(html).toContain('No Executive Data');
  });

  it('renders complete executive dashboard with health, compliance, bottlenecks, risks, opportunities, and simulation lab', () => {
    const html = renderDashboard({
      data: mockPayload,
      loading: false,
      error: null,
      filters: initialFilters,
      onFilterChange: vi.fn(),
      onResetFilters: vi.fn(),
    });

    // Header & Dataset
    expect(html).toContain('Executive Intelligence');
    expect(html).toContain('Procure to Pay 2026');

    // Key Takeaways Hero Banner
    expect(html).toContain('MOST CRITICAL FINDING');
    expect(html).toContain('PRIORITY RECOMMENDED ACTION');
    expect(html).toContain('Missing Mandatory Approval Gate');
    expect(html).toContain('Deploy SLA Auto-Escalation at Payment Approval');

    // Health Card & Composite Heuristic Label
    expect(html).toContain('Overall Process Health');
    expect(html).toContain('Custom Composite Heuristic');
    expect(html).toContain('82');
    expect(html).toContain('Good');
    expect(html).toContain('72.8%');
    expect(html).toContain('96.8%');
    expect(html).toContain('1,073 min (17.9 h)');

    // Compliance Card
    expect(html).toContain('Critical Compliance Findings');
    expect(html).toContain('Missing Mandatory Approval Gate');
    expect(html).toContain('POL-01');
    expect(html).toContain('CRITICAL');
    expect(html).toContain('4 cases');

    // Top Bottlenecks Card
    expect(html).toContain('Top Operational Bottlenecks');
    expect(html).toContain('Payment approval');
    expect(html).toContain('177.4 min');
    expect(html).toContain('405.1 hrs wait');

    // Historical Risk Warnings
    expect(html).toContain('Historical Risk &amp; Delay Warnings');
    expect(html).toContain('CASE-99');
    expect(html).toContain('85/100');
    expect(html).toContain('Heuristic score');
    expect(html).toContain('not calibrated breach probabilities');

    // Opportunities & Actions
    expect(html).toContain('Prioritized Improvement Opportunities');
    expect(html).toContain('Compress Queue Latency at Payment Approval');
    expect(html).toContain('P1');
    expect(html).toContain('-62.1 min');

    expect(html).toContain('Evidence-Backed Recommended Actions');
    expect(html).toContain('Deploy SLA Auto-Escalation at Payment Approval');
    expect(html).toContain('Procurement &amp; Accounts Payable Operations');

    // Simulation Lab
    expect(html).toContain('Potential Improvement Estimates (What-If Simulation)');
    expect(html).toContain('25% Wait Reduction');
    expect(html).toContain('1,028.6 min (17.1 h)');
    expect(html).toContain('4.1%');
  });

  it('formats executive numbers, percentages, and minutes correctly', () => {
    expect(formatExecutiveCount(null)).toBe('Unknown');
    expect(formatExecutiveCount(0)).toBe('0');
    expect(formatExecutiveCount(1250)).toBe('1,250');

    expect(formatExecutivePercent(null)).toBe('Unknown');
    expect(formatExecutivePercent(0)).toBe('0%');
    expect(formatExecutivePercent(72.8)).toBe('72.8%');

    expect(formatExecutiveMinutes(null)).toBe('Unknown');
    expect(formatExecutiveMinutes(0)).toBe('0 min');
    expect(formatExecutiveMinutes(45)).toBe('45 min');
    expect(formatExecutiveMinutes(120)).toBe('120 min (2 h)');
    expect(formatExecutiveMinutes(2880)).toBe('2,880 min (2 d)');
  });
});
