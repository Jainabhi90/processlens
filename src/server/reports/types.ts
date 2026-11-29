import type { Scenario, CohortFilter } from '../../contracts';

export type ReportSectionKey =
  | 'cover'
  | 'datasetInfo'
  | 'executiveSummary'
  | 'processHealth'
  | 'workflow'
  | 'bottlenecks'
  | 'compliance'
  | 'rootCause'
  | 'optimization'
  | 'simulation'
  | 'historicalRisks'
  | 'recommendations'
  | 'evidence';

export interface ReportConfig {
  title?: string;
  subtitle?: string;
  executiveSummaryNote?: string;
  preparedFor?: string;
  preparedBy?: string;
  classification?: 'CONFIDENTIAL' | 'INTERNAL' | 'AUDIT GRADE';
  sections?: Partial<Record<ReportSectionKey, boolean>>;
  includeSimulation?: boolean;
  simulationIntervention?: {
    activity: string;
    fraction: number;
  };
  filter?: CohortFilter;
}

export interface ProcessAuditReportData {
  config: ReportConfig;
  generatedAtMs: number;
  generatedAtFormatted: string; // Asia/Kolkata formatted time

  datasetInfo: {
    datasetId: string;
    name: string;
    scenario: Scenario;
    importedAtMs: number;
    importedAtFormatted: string;
    schemaVersion: string;
    engineVersion: string;
    status: 'ready' | 'partial';
    dataHealthScorePct: number;
    counts: {
      cases: number;
      events: number;
      completed: number;
      inProgress: number;
      unknown: number;
    };
  };

  executiveSummary: {
    verdict: 'conforming' | 'requires_attention' | 'critical_nonconformance';
    verdictTitle: string;
    verdictDescription: string;
    conformanceRatePct: number;
    medianThroughputMin: number | null;
    meanThroughputMin: number | null;
    p90ThroughputMin: number | null;
    totalCases: number;
    completedCases: number;
    controlGapCases: number;
    unauthorizedRouteCases: number;
    topBottleneckActivity: string | null;
    projectedSavingsMin: number | null;
  };

  processHealth: {
    counts: {
      cases: number;
      completed: number;
      inProgress: number;
      unknown: number;
      conformingCompleted: number;
      controlGaps: number;
    };
    elapsed: {
      count: number;
      mean: number | null;
      median: number | null;
      p90: number | null;
      max: number | null;
      sum: number | null;
    };
    dataQuality: {
      validCasesPct: number;
      issuesCount: number;
    };
  };

  workflow: {
    topVariants: Array<{
      rank: number;
      pathString: string;
      caseCount: number;
      casePercentage: number;
      medianElapsedMin: number | null;
      flags: string[];
    }>;
    flowNodes: Array<{
      id: string;
      label: string;
      occurrenceCount: number;
      distinctCaseCount: number;
      medianWaitMin: number | null;
    }>;
    flowEdges: Array<{
      from: string;
      to: string;
      count: number;
      distinctCaseCount: number;
    }>;
  };

  bottlenecks: {
    topWaitTransitions: Array<{
      from: string;
      to: string;
      transitionCount: number;
      medianWaitMin: number | null;
      p90WaitMin: number | null;
    }>;
    topQueueActivities: Array<{
      activity: string;
      occurrenceCount: number;
      medianWaitMin: number | null;
      p90WaitMin: number | null;
      processingMin: number | null;
    }>;
    totalQueueTimeMin: number | null;
  };

  compliance: {
    verdicts: {
      conforming: number;
      controlGap: number;
      review: number;
      incomplete: number;
      unknown: number;
    };
    findings: Array<{
      id: string;
      flag: string;
      ruleId: string;
      severity: 'critical' | 'high' | 'medium' | 'low';
      description: string;
      impactedCasesCount: number;
      sampleCaseIds: string[];
    }>;
    sopRules: Array<{
      route: string;
      sequence: number;
      activity: string;
      control: string;
    }>;
  };

  rootCause: {
    departmentHandoffs: Array<{
      fromDept: string;
      toDept: string;
      count: number;
      meanWaitMin: number | null;
      reworkRatePct: number;
    }>;
    delayCorrelations: Array<{
      dimension: string;
      category: string;
      sampleSize: number;
      medianElapsedMin: number | null;
      delayRatio: number;
      description: string;
    }>;
  };

  optimization: {
    opportunities: Array<{
      type: string;
      title: string;
      description: string;
      eligibleCasesCount: number;
      projectedReductionMin: number | null;
    }>;
    routeComparisons: Array<{
      route: string;
      sampleSize: number;
      medianElapsedMin: number | null;
      path: string[];
    }>;
  };

  simulation: {
    available: boolean;
    intervention?: {
      activity: string;
      fraction: number;
    };
    baselineMedianMin: number | null;
    projectedMedianMin: number | null;
    deltaMedianMin: number | null;
    queueReductionMin: number | null;
    affectedCaseCount: number;
  } | null;

  historicalRisks: {
    riskBreakdown: {
      normal: number;
      watch: number;
      high: number;
      unknown: number;
    };
    highRiskCases: Array<{
      caseId: string;
      activity: string | null;
      level: string;
      elapsedMin: number | null;
      p75: number | null;
      p90: number | null;
      state: string;
    }>;
  };

  recommendations: Array<{
    priority: 'P0' | 'P1' | 'P2';
    category: 'Compliance & Control' | 'Bottleneck Relief' | 'Route Standardization' | 'Data Quality';
    title: string;
    description: string;
    operationalArea: string;
    expectedImpact: string;
    evidenceCount: number;
  }>;

  evidenceAndLimitations: {
    traceability: {
      datasetId: string;
      totalEventsCount: number;
      auditedCasesCount: number;
      sampleEvidenceIds: string[];
    };
    limitations: string[];
    assuranceStatement: string;
  };
}
