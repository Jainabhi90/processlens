export type ComplianceCategoryKey =
  | 'mandatory_gaps'
  | 'unauthorized_routes'
  | 'review_rework'
  | 'incomplete_cases'
  | 'evidence_gaps';

export type ComplianceFindingStatus = 'pending' | 'final';
export type ComplianceEvidenceCompleteness = 'complete' | 'partial';

export interface ComplianceCategoryMetrics {
  count: number | null;
  denominator: number | null;
}

export interface ComplianceFindingRecord {
  id: string;
  caseId: string;
  code?: string;
  message: string;
  evidenceIds: string[];
  limitations: string[];
  category: ComplianceCategoryKey;
  findingStatus: ComplianceFindingStatus | null;
  evidenceCompleteness: ComplianceEvidenceCompleteness | null;
  flags?: readonly string[];
  title?: string;
  datasetId?: string;
  kind?: 'observation' | 'hypothesis' | 'projection';
  value?: number | string | null;
  unit?: string;
  sampleSize?: number;
  method?: string;
  filter?: Record<string, unknown>;
  caseIds?: string[];
  eventIds?: string[];
  ruleIds?: string[];
  recommendation?: string;
  quality?: 'complete' | 'partial' | 'unknown';
}

export interface CompliancePreparedData {
  datasetLabel?: string | null;
  totalFindings?: number | null;
  totalCasesDenominator?: number | null;
  categories: Partial<Record<ComplianceCategoryKey, ComplianceCategoryMetrics>>;
  findings: readonly ComplianceFindingRecord[] | null;
}

export type ComplianceViewState =
  | {
      status: 'empty';
      title?: string;
      description?: string;
    }
  | {
      status: 'loading';
      label?: string;
      description?: string;
    }
  | {
      status: 'error';
      title?: string;
      message: string;
      code?: string;
      details?: string;
      onRetry?: () => void;
    }
  | {
      status: 'ready';
      data: CompliancePreparedData;
    };

export interface ComplianceViewProps {
  state: ComplianceViewState;
  importHref?: string;
  getCaseHref?: (caseId: string) => string;
  className?: string;
}
