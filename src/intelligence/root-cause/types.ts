import type { CaseResult, CaseInput, Event, SOPStep } from '../../contracts';

export type FindingCategory =
  | 'cohort_delay'
  | 'department_handoff'
  | 'rework_loop'
  | 'route_deviation';

export type EvidenceStatus =
  | 'sufficient_evidence'
  | 'insufficient_sample'
  | 'no_significant_difference';

export interface SupportingStatistics {
  metricName: string;
  delayedCohortMean: number | null;
  baselineCohortMean: number | null;
  delayedCohortMedian: number | null;
  baselineCohortMedian: number | null;
  differenceMean: number | null;
  ratioMean: number | null;
  delayedSampleSize: number;
  baselineSampleSize: number;
  minSampleSizeRequired: number;
  hasSufficientEvidence: boolean;
  pValue: number | null;
  effectSize: number | null; // e.g. Cohen's d or percentage delta
  metadata?: Record<string, unknown>;
}

export interface RootCauseHypothesis {
  id: string;
  title: string;
  category: FindingCategory;
  status: EvidenceStatus;
  observedFinding: string;
  supportingStatistics: SupportingStatistics;
  hypothesis: string;
  limitation: string;
  recommendedHumanInvestigation: string;
  sourceCaseIds: string[];
  activityNames: string[];
  evidenceIds: string[];
}

export interface HandoffTransition {
  fromDepartment: string;
  toDepartment: string;
  activityFrom: string;
  activityTo: string;
  waitMin: number | null;
  caseId: string;
  evidenceIds: string[];
}

export interface HandoffAnalysisItem {
  fromDepartment: string;
  toDepartment: string;
  transitionCount: number;
  caseCount: number;
  caseIds: string[];
  averageWaitMin: number | null;
  medianWaitMin: number | null;
  evidenceIds: string[];
}

export interface DepartmentHandoffReport {
  totalHandoffs: number;
  casesWithHandoffsCount: number;
  casesWithoutHandoffsCount: number;
  handoffsByPair: HandoffAnalysisItem[];
  meanWaitWithHandoffs: number | null;
  meanWaitWithoutHandoffs: number | null;
  reworkRateWithHandoffs: number; // percentage (0-100)
  reworkRateWithoutHandoffs: number; // percentage (0-100)
  deviationRateWithHandoffs: number; // percentage (0-100)
  deviationRateWithoutHandoffs: number; // percentage (0-100)
}

export interface CohortComparison {
  dimension: 'priority' | 'complexity' | 'department' | 'site' | 'channel';
  groupKey: string;
  totalCases: number;
  delayedCasesCount: number;
  meanElapsedMin: number | null;
  medianElapsedMin: number | null;
  hypotheses: RootCauseHypothesis[];
}

export interface InvestigationOptions {
  minSampleSize?: number; // default: 5
  delayThresholdPercentile?: number; // default: 75 (p75 of elapsed times)
  explicitDelayThresholdMin?: number; // optional manual override in minutes
  significanceLevel?: number; // default: 0.05
}

export interface RootCauseInvestigationSummary {
  totalCasesAnalyzed: number;
  delayedCasesCount: number;
  baselineCasesCount: number;
  delayThresholdMin: number | null;
  hypotheses: RootCauseHypothesis[];
  insufficientEvidenceCount: number;
  handoffReport: DepartmentHandoffReport;
  cohortComparisons: CohortComparison[];
}
