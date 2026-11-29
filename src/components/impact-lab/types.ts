import type { SimulationResult } from '@/contracts/handoff';

export interface InterventionItem {
  id: string;
  activity: string;
  fraction: number; // 0 to 1
}

export interface ImpactScenario {
  id: string;
  name: string;
  description: string;
  interventions: InterventionItem[];
  isPreset?: boolean;
  createdAt: number;
}

export interface ScenarioSimulationState {
  scenarioId: string;
  loading: boolean;
  error: string | null;
  result: SimulationResult | null;
}

export interface ScenarioComparisonRow {
  scenarioId: string;
  scenarioName: string;
  description: string;
  interventionsCount: number;
  interventionsSummary: string;
  eligibleCaseCount: number;
  rejectedCaseCount: number;
  totalCases: number;
  eligibleRatio: number; // 0 to 1
  baselineMedianMin: number | null;
  projectedMedianMin: number | null;
  deltaMedianMin: number | null;
  medianReductionPercent: number | null;
  baselineMeanMin: number | null;
  projectedMeanMin: number | null;
  deltaMeanMin: number | null;
  meanReductionPercent: number | null;
  baselineTotalQueueMin: number | null;
  projectedTotalQueueMin: number | null;
  queueTimeSavedMin: number | null;
  queueReductionPercent: number | null;
  baselineP75Min: number | null;
  projectedP75Min: number | null;
  baselineP90Min: number | null;
  projectedP90Min: number | null;
  complianceSafe: boolean;
  assumptions: string[];
  limitations: string[];
}

export type ImpactLabActiveTab = 'dashboard' | 'comparison' | 'caseBreakdown';
