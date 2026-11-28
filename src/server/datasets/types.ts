import type {
  CaseInput,
  CaseResult,
  CohortFilter,
  DatasetFilters,
  Event,
  Finding,
  ImportIssue,
  ImportResult,
  NormalizedDataset,
  Snapshot,
  SOPStep,
} from '../../contracts';

export type { CohortFilter, DatasetFilters };

export interface DatasetMetadata {
  id: string;
  datasetId: string;
  name: string;
  scenario: string;
  sha256?: string;
  importedAt?: number;
  importedAtMs?: number;
  schemaVersion: string;
  engineVersion: string;
  status: 'ready' | 'partial' | 'invalid';
  counts?: {
    cases: number;
    events: number;
    completed: number;
    inProgress: number;
    unknown: number;
  };
  health?: ImportResult;
}

export interface DatasetSnapshotData {
  dataset: NormalizedDataset;
  snapshot: Snapshot;
  metadata: {
    datasetId: string;
    schemaVersion: string;
    engineVersion: string;
  };
}

export interface CaseDetail {
  caseId: string;
  datasetId: string;
  result: CaseResult;
  input: CaseInput | null;
  events: Event[];
  sop: SOPStep[];
  issues: ImportIssue[];
  findings: Finding[];
  metadata: {
    datasetId: string;
    schemaVersion: string;
    engineVersion: string;
  };
}

export interface CasePage {
  rows: CaseResult[];
  total: number;
  page: number;
  pageSize: number;
  filter: CohortFilter;
}
