import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult, ConformanceResult } from '@/contracts';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import {
  calculateProcessHealth,
  derivePrioritizedOpportunities,
  deriveRecommendedActions,
  extractCriticalComplianceFindings,
  extractHistoricalRiskWarnings,
  extractTopBottlenecks,
  runExecutiveSimulations,
} from '@/components/executive/calculations';

describe('Executive Intelligence Calculations', () => {
  const mockCases: CaseResult[] = [
    {
      caseId: 'CASE-01',
      route: 'Standard',
      status: 'Completed',
      path: ['Start', 'Approval', 'End'],
      completedPath: ['Start', 'Approval', 'End'],
      elapsedMin: 120,
      elapsedKind: 'final',
      longestWait: null,
      flags: [],
      dataQuality: 'complete',
      evidenceIds: ['E1', 'E2'],
      activities: [
        {
          key: 'Start_0',
          name: 'Start',
          startMs: 1000,
          endMs: 61000,
          waitMin: 0,
          processMin: 1,
          startEventId: 'E1',
          endEventId: 'E2',
          flags: [],
        },
        {
          key: 'Approval_1',
          name: 'Approval',
          startMs: 61000,
          endMs: 7201000,
          waitMin: 100,
          processMin: 19,
          startEventId: 'E3',
          endEventId: 'E4',
          flags: [],
        },
      ],
    },
    {
      caseId: 'CASE-02',
      route: 'Standard',
      status: 'In progress',
      path: ['Start', 'Approval'],
      completedPath: ['Start'],
      elapsedMin: 300,
      elapsedKind: 'observed',
      longestWait: null,
      flags: [],
      dataQuality: 'complete',
      evidenceIds: ['E5'],
      activities: [
        {
          key: 'Approval_0',
          name: 'Approval',
          startMs: 2000,
          endMs: 18002000,
          waitMin: 250,
          processMin: 50,
          startEventId: 'E5',
          endEventId: 'E6',
          flags: [],
        },
      ],
    },
  ];

  const mockInputs: CaseInput[] = [
    {
      caseId: 'CASE-01',
      priority: 'Normal',
      complexity: 'Low',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Approved',
      channel: 'Web',
      site: 'HQ',
    },
    {
      caseId: 'CASE-02',
      priority: 'High',
      complexity: 'High',
      openedAtMs: 2000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      channel: 'Portal',
      site: 'Branch',
    },
  ];

  const mockConformance: ConformanceResult[] = [
    {
      caseId: 'CASE-01',
      route: 'Standard',
      expectedPath: ['Start', 'Approval', 'End'],
      observedPath: ['Start', 'Approval', 'End'],
      applicableRuleIds: [],
      flags: [],
      evidenceIds: [],
      quality: 'complete',
      verdict: 'conforming',
      findings: [],
      limitations: [],
    },
    {
      caseId: 'CASE-02',
      route: 'Standard',
      expectedPath: ['Start', 'Approval', 'End'],
      observedPath: ['Start', 'Approval'],
      applicableRuleIds: ['POL-MANDATORY-01'],
      flags: ['MISSING_MANDATORY'],
      evidenceIds: ['E5'],
      quality: 'complete',
      verdict: 'control-gap',
      findings: [
        {
          id: 'F1',
          datasetId: 'ds-test',
          kind: 'observation',
          title: 'Missing Mandatory Approval',
          value: null,
          sampleSize: 1,
          method: 'rule',
          filter: {},
          caseIds: ['CASE-02'],
          eventIds: [],
          ruleIds: ['POL-MANDATORY-01'],
          limitations: [],
          recommendation: 'Enforce approval before transition',
          quality: 'complete',
        },
      ],
      limitations: [],
    },
  ];

  const mockAnalytics: ProcessAnalyticsSummary = {
    totalCases: 2,
    elapsed: {
      finalElapsed: {
        count: 1,
        excludedCount: 0,
        mean: 120,
        median: 120,
        p90: 120,
        max: 120,
        total: 120,
      },
      observedElapsed: {
        count: 1,
        excludedCount: 0,
        mean: 300,
        median: 300,
        p90: 300,
        max: 300,
        total: 300,
      },
      unknownElapsedCount: 0,
    },
    activities: {
      Approval: {
        activity: 'Approval',
        caseCount: 2,
        occurrenceCount: 2,
        reworkCaseCount: 0,
        reworkFrequency: 0,
        totalReworkOccurrences: 0,
        wait: { count: 2, excludedCount: 0, mean: 175, median: 175, p90: 250, max: 250, total: 350 },
        processing: { count: 2, excludedCount: 0, mean: 34.5, median: 34.5, p90: 50, max: 50, total: 69 },
      },
    },
    rankings: {
      byAverageWait: [{ activity: 'Approval', meanWait: 175, sampleCount: 2 }],
      byCumulativeWait: [{ activity: 'Approval', totalWait: 350, sampleCount: 2 }],
      byP90Wait: [{ activity: 'Approval', p90Wait: 250, sampleCount: 2 }],
    },
    groupings: {
      byDepartment: [],
      byPriority: [],
      byComplexity: [],
      bySite: [],
      byChannel: [],
    },
  };

  it('calculates transparent process health with audit trail for normal cohort', () => {
    const health = calculateProcessHealth(mockCases, mockInputs, mockConformance, mockAnalytics);

    expect(health.totalCases).toBe(2);
    expect(health.completedCases).toBe(1);
    expect(health.inProgressCases).toBe(1);
    expect(health.conformantCases).toBe(1);
    expect(health.conformanceRatePercent).toBe(50);
    expect(health.casesWithMandatoryGaps).toBe(1);
    expect(health.mandatoryControlIntegrityPercent).toBe(50);
    expect(health.overallScore).toBeGreaterThan(0);
    expect(health.overallScore).toBeLessThanOrEqual(100);

    // Audit trail verification
    expect(health.auditTrail.factors).toHaveLength(3);
    const complianceFactor = health.auditTrail.factors.find((f) => f.name === 'Compliance Integrity');
    expect(complianceFactor).toBeDefined();
    expect(complianceFactor?.weightPercent).toBe(40);
    expect(complianceFactor?.numerator).toBe(1);
    expect(complianceFactor?.denominator).toBe(2);
  });

  it('handles empty cohort without errors and returns zero score', () => {
    const emptyHealth = calculateProcessHealth([], [], [], mockAnalytics);
    expect(emptyHealth.totalCases).toBe(0);
    expect(emptyHealth.overallScore).toBe(0);
    expect(emptyHealth.statusTone).toBe('danger');
    expect(emptyHealth.medianCycleTimeMin).toBeNull();
  });

  it('extracts critical compliance findings with affected case counts and rule IDs', () => {
    const findings = extractCriticalComplianceFindings(mockConformance, mockCases);
    expect(findings.length).toBeGreaterThan(0);

    const mandatory = findings.find((f) => f.category === 'mandatory_gaps');
    expect(mandatory).toBeDefined();
    expect(mandatory?.severity).toBe('critical');
    expect(mandatory?.affectedCasesCount).toBe(1);
    expect(mandatory?.caseIds).toContain('CASE-02');
  });

  it('extracts top operational bottlenecks sorted by cumulative wait', () => {
    const bottlenecks = extractTopBottlenecks(mockAnalytics, mockCases);
    expect(bottlenecks).toHaveLength(1);
    expect(bottlenecks[0].activity).toBe('Approval');
    expect(bottlenecks[0].rank).toBe(1);
    expect(bottlenecks[0].meanWaitMin).toBe(175);
    expect(bottlenecks[0].cumulativeWaitHours).toBe(Math.round((350 / 60) * 10) / 10);
    expect(bottlenecks[0].caseIds).toEqual(['CASE-01', 'CASE-02']);
  });

  it('extracts historical risk warnings for active cases with high delay exposure', () => {
    const warnings = extractHistoricalRiskWarnings(mockCases, mockInputs, mockAnalytics);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0].caseId).toBe('CASE-02');
    expect(warnings[0].breachProbability).toBeGreaterThanOrEqual(0.5);
    expect(warnings[0].severity).toBe('critical');
  });

  it('derives prioritized improvement opportunities and evidence-backed actions', () => {
    const bottlenecks = extractTopBottlenecks(mockAnalytics, mockCases);
    const findings = extractCriticalComplianceFindings(mockConformance, mockCases);
    const opportunities = derivePrioritizedOpportunities(null, bottlenecks, findings, mockCases);

    expect(opportunities.length).toBeGreaterThan(0);
    expect(opportunities[0].priorityRank).toBe('P1');
    expect(opportunities[0].estimatedCycleTimeReductionMin).toBeGreaterThan(0);

    const actions = deriveRecommendedActions(opportunities, findings, bottlenecks, 'procurement');
    expect(actions.length).toBeGreaterThan(0);
    expect(actions[0].operationalOwner).toContain('Procurement');
    expect(actions[0].evidenceAnchors.length).toBeGreaterThan(0);
  });

  it('runs discrete-event simulations for 25% and 50% bottleneck reductions', () => {
    const bottlenecks = extractTopBottlenecks(mockAnalytics, mockCases);
    const simulations = runExecutiveSimulations(mockCases, bottlenecks);

    expect(simulations.length).toBeGreaterThan(0);
    expect(simulations[0].interventionActivity).toBe('Approval');
    expect(simulations[0].reductionFraction).toBe(0.25);
    expect(simulations[0].isValid).toBe(true);
  });
});
