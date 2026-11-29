import type { StatusTone } from '@/components/workspace/StatusLabel';

export type ExecutiveSeverity = 'critical' | 'warning' | 'info';
export type OpportunityPriority = 'P1' | 'P2' | 'P3';
export type ActionUrgency = 'Immediate' | 'Short-Term' | 'Strategic';

export interface AuditFactor {
  name: string;
  weightPercent: number;
  score: number;
  formula: string;
  numerator: number;
  denominator: number;
  unit: string;
  description: string;
}

export interface CalculationAuditTrail {
  overallFormula: string;
  factors: AuditFactor[];
  dataQualityNotes: string[];
}

export interface ProcessHealthSummary {
  overallScore: number;
  statusTone: StatusTone;
  statusLabel: 'Excellent' | 'Good' | 'At Risk' | 'Critical';
  totalCases: number;
  completedCases: number;
  inProgressCases: number;
  conformantCases: number;
  conformanceRatePercent: number;
  casesWithMandatoryGaps: number;
  mandatoryControlIntegrityPercent: number;
  medianCycleTimeMin: number | null;
  p90CycleTimeMin: number | null;
  onTimeCompletionRatePercent: number | null;
  flowEfficiencyPercent: number | null;
  frictionRatio: number | null;
  auditTrail: CalculationAuditTrail;
}

export interface CriticalComplianceFinding {
  id: string;
  ruleId: string;
  title: string;
  description: string;
  category: 'mandatory_gaps' | 'unauthorized_routes' | 'review_rework' | 'incomplete_cases' | 'evidence_gaps';
  severity: ExecutiveSeverity;
  affectedCasesCount: number;
  caseIds: string[];
  recommendedControlRemedy: string;
}

export interface TopBottleneck {
  activity: string;
  rank: number;
  meanWaitMin: number;
  meanProcessMin: number;
  cumulativeWaitHours: number;
  p90WaitMin: number | null;
  sampleCount: number;
  frictionRatio: number;
  rootCauseHighlight: string | null;
  caseIds: string[];
}

export interface HistoricalRiskWarning {
  caseId: string;
  priority: string;
  complexity: string;
  status: string;
  openedAtMs: number;
  breachProbability: number;
  primaryRiskFactor: string;
  severity: ExecutiveSeverity;
  recommendedIntervention: string;
}

export interface PrioritizedOpportunity {
  id: string;
  priorityRank: OpportunityPriority;
  title: string;
  category: 'Route Optimization' | 'Bottleneck Elimination' | 'Rework Prevention';
  description: string;
  estimatedCycleTimeReductionMin: number;
  percentageReduction: number;
  affectedCasesCount: number;
  eligibleCaseIds: string[];
  feasibility: 'High' | 'Medium' | 'Low';
  riskLevel: 'Low' | 'Medium';
}

export interface EvidenceAnchor {
  label: string;
  value: string;
}

export interface EvidenceBackedAction {
  id: string;
  actionTitle: string;
  executiveRationale: string;
  operationalOwner: string;
  urgency: ActionUrgency;
  evidenceAnchors: EvidenceAnchor[];
  expectedImpact: string;
}

export interface SimulationScenarioResult {
  id: string;
  title: string;
  description: string;
  interventionActivity: string;
  reductionFraction: number;
  baselineMedianMin: number | null;
  projectedMedianMin: number | null;
  medianSavedMin: number | null;
  percentImprovement: number | null;
  affectedCasesCount: number;
  isValid: boolean;
}

export interface ExecutiveDashboardPayload {
  datasetId: string;
  datasetName: string;
  scenario: string;
  cohortFilters: {
    status?: string;
    priority?: string;
    complexity?: string;
    site?: string;
    channel?: string;
    q?: string;
  };
  health: ProcessHealthSummary;
  complianceFindings: CriticalComplianceFinding[];
  bottlenecks: TopBottleneck[];
  risks: HistoricalRiskWarning[];
  opportunities: PrioritizedOpportunity[];
  actions: EvidenceBackedAction[];
  simulations: SimulationScenarioResult[];
}
