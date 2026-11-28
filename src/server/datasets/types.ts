import type { CaseInput, CaseResult, Event, Finding, ImportIssue, ImportResult, NormalizedDataset, Snapshot, SOPStep } from '../../contracts';
import { caseFilterSchema } from '../../contracts';
import { z } from 'zod';

export type DatasetFilters = z.infer<typeof caseFilterSchema>;
export type CohortFilter = Omit<DatasetFilters, 'page' | 'pageSize'>;

export type DatasetMetadata = {
  id: string;
  datasetId: string;
  name: string;
  sha256: string;
  scenario: string;
  importedAt: number;
  importedAtMs: number;
  schemaVersion: string;
  engineVersion: string;
  status: 'ready' | 'partial' | 'invalid';
  counts: {
    cases: number;
    events: number;
    completed: number;
    inProgress: number;
    unknown: number;
  };
  health: ImportResult;
};

export type CaseDetail = {
  caseId: string;
  datasetId: string;
  result: CaseResult;
  input: CaseInput | null;
  events: Event[];
  sop: SOPStep[];
  issues: ImportIssue[];
  findings: Finding[];
  conformance: {
    flags: string[];
    evidenceIds: string[];
    dataQuality: CaseResult['dataQuality'];
  };
  metadata: {
    datasetId: string;
    schemaVersion: string;
    engineVersion: string;
  };
};

export type CasePage = {
  rows: CaseResult[];
  total: number;
  page: number;
  pageSize: number;
  filter: CohortFilter;
};

export type DatasetSnapshotData = {
  dataset: NormalizedDataset;
  snapshot: Snapshot;
  metadata: DatasetMetadata;
};
