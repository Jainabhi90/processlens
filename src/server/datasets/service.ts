import type { DatabaseSync } from '../database';
import type {
  CaseResult,
  CohortFilter,
  DatasetFilters,
  Event,
  ImportIssue,
  NormalizedDataset,
  Snapshot,
} from '../../contracts';
import {
  CANONICAL_ENGINE_VERSION,
  CANONICAL_SCHEMA_VERSION,
  selectCaseCohort,
} from '../../contracts';
import { getDatabase, withTransaction } from '../database';
import {
  getCanonicalSnapshotRecord,
  getDatasetRecord,
  getLatestImportForDataset,
  getSnapshotRecord,
  insertDatasetRecord,
  insertImportRecord,
  insertSnapshotRecord,
  listDatasetRecords,
} from './storage';
import type { CaseDetail, CasePage, DatasetMetadata, DatasetSnapshotData } from './types';

export class DatasetService {
  constructor(private dbGetter: () => DatabaseSync = getDatabase) {}

  private get db(): DatabaseSync {
    return this.dbGetter();
  }

  /**
   * Retrieves dataset snapshot using the canonical engine-version selection rule.
   * If engineVersion is omitted, CANONICAL_ENGINE_VERSION ('0.2.0') is selected.
   */
  public async getDatasetSnapshot(
    datasetId: string,
    engineVersion?: string
  ): Promise<DatasetSnapshotData | null> {
    if (!datasetId?.trim()) return null;

    const row = getDatasetRecord(this.db, datasetId);
    if (!row) return null;

    const snapshotRow = engineVersion
      ? getSnapshotRecord(this.db, datasetId, engineVersion)
      : getCanonicalSnapshotRecord(this.db, datasetId, CANONICAL_ENGINE_VERSION);

    if (!snapshotRow) return null;

    const dataset: NormalizedDataset = JSON.parse(row.input_json);
    const snapshot: Snapshot = JSON.parse(snapshotRow.result_json);

    return {
      dataset,
      snapshot,
      metadata: {
        datasetId: row.id,
        schemaVersion: row.schema_version,
        engineVersion: snapshotRow.engine_version,
      },
    };
  }

  public async getDatasetMetadata(datasetId: string): Promise<DatasetMetadata | null> {
    const row = getDatasetRecord(this.db, datasetId);
    if (!row) return null;

    const latestSnapshot = getCanonicalSnapshotRecord(this.db, row.id, CANONICAL_ENGINE_VERSION);
    const latestImport = getLatestImportForDataset(this.db, row.id);
    const issues: ImportIssue[] = latestImport ? JSON.parse(latestImport.validation_json) : [];

    let dataset: NormalizedDataset | null = null;
    try {
      dataset = JSON.parse(row.input_json);
    } catch {
      dataset = null;
    }

    const cases = dataset?.cases ?? [];
    const events = dataset?.events ?? [];

    return {
      id: row.id,
      datasetId: row.id,
      name: `${row.scenario} (${row.id})`,
      scenario: row.scenario,
      sha256: row.sha256,
      importedAt: row.imported_at,
      importedAtMs: row.imported_at,
      schemaVersion: row.schema_version,
      engineVersion: latestSnapshot?.engine_version ?? CANONICAL_ENGINE_VERSION,
      status: row.status as 'ready' | 'partial' | 'invalid',
      counts: {
        cases: cases.length,
        events: events.length,
        completed: cases.filter((c) => c.status === 'Completed').length,
        inProgress: cases.filter((c) => c.status === 'In progress').length,
        unknown: cases.filter((c) => c.status === 'Unknown').length,
      },
      health: {
        datasetId: row.id,
        status: row.status === 'invalid' ? 'invalid' : 'ready',
        issues,
      },
    };
  }

  public async listDatasets(): Promise<DatasetMetadata[]> {
    const rows = listDatasetRecords(this.db);
    const result: DatasetMetadata[] = [];
    for (const row of rows) {
      const meta = await this.getDatasetMetadata(row.id);
      if (meta) {
        result.push(meta);
      }
    }
    return result;
  }

  public saveDatasetAtomic(
    dataset: NormalizedDataset,
    snapshot: Snapshot,
    issues: ImportIssue[] = []
  ): DatasetMetadata {
    const now = Date.now();
    const datasetId = dataset.datasetId;
    const sha256 = dataset.inputHash;
    const schemaVersion = dataset.schemaVersion || CANONICAL_SCHEMA_VERSION;
    const engineVersion = snapshot.engineVersion || CANONICAL_ENGINE_VERSION;

    withTransaction(this.db, () => {
      insertDatasetRecord(this.db, {
        id: datasetId,
        sha256,
        scenario: dataset.scenario,
        imported_at: now,
        schema_version: schemaVersion,
        input_json: JSON.stringify(dataset),
        status: 'ready',
      });

      insertSnapshotRecord(this.db, {
        dataset_id: datasetId,
        engine_version: engineVersion,
        result_json: JSON.stringify(snapshot),
        computed_at: now,
      });

      insertImportRecord(this.db, {
        id: `imp_${now}_${Math.random().toString(36).substring(2, 8)}`,
        dataset_id: datasetId,
        validation_json: JSON.stringify(issues),
        state: 'ready',
      });
    });

    const cases = dataset.cases ?? [];
    const events = dataset.events ?? [];

    return {
      id: datasetId,
      datasetId,
      name: `${dataset.scenario} (${datasetId})`,
      scenario: dataset.scenario,
      sha256,
      importedAt: now,
      importedAtMs: now,
      schemaVersion,
      engineVersion,
      status: 'ready',
      counts: {
        cases: cases.length,
        events: events.length,
        completed: cases.filter((c) => c.status === 'Completed').length,
        inProgress: cases.filter((c) => c.status === 'In progress').length,
        unknown: cases.filter((c) => c.status === 'Unknown').length,
      },
      health: {
        datasetId,
        status: 'ready',
        issues,
      },
    };
  }

  public async getFilteredDataset(
    datasetId: string,
    filter: CohortFilter
  ): Promise<{
    dataset: NormalizedDataset;
    snapshot: Snapshot;
    cases: CaseResult[];
    matchingEvents: Event[];
  } | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;

    const { dataset, snapshot } = data;
    const filteredCases = selectCaseCohort(snapshot.cases, dataset.cases, filter);
    const caseIdSet = new Set(filteredCases.map((c: CaseResult) => c.caseId));
    const matchingEvents = dataset.events.filter((e) => caseIdSet.has(e.caseId));

    return {
      dataset,
      snapshot,
      cases: filteredCases,
      matchingEvents,
    };
  }

  public async getCaseDetail(datasetId: string, caseId: string): Promise<CaseDetail | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;

    const { dataset, snapshot, metadata } = data;
    const caseResult = snapshot.cases.find((c) => c.caseId === caseId);
    if (!caseResult) return null;

    const caseInput = dataset.cases.find((c) => c.caseId === caseId) ?? null;
    const events = dataset.events.filter((e) => e.caseId === caseId);
    const sop = dataset.sop.filter((s) => s.route === caseResult.route);
    const findings = snapshot.findings.filter((f) => f.caseId === caseId);

    return {
      caseId,
      datasetId,
      result: caseResult,
      input: caseInput,
      events,
      sop,
      issues: [],
      findings,
      metadata,
    };
  }

  public async listCases(
    datasetId: string,
    filters: DatasetFilters
  ): Promise<CasePage | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;

    const { dataset, snapshot } = data;
    const { page = 1, pageSize = 25, ...cohortFilter } = filters;
    const matchingCases = selectCaseCohort(snapshot.cases, dataset.cases, cohortFilter);

    const startIndex = (page - 1) * pageSize;
    const pageRows = matchingCases.slice(startIndex, startIndex + pageSize);

    return {
      rows: pageRows,
      total: matchingCases.length,
      page,
      pageSize,
      filter: cohortFilter,
    };
  }
}

export const defaultDatasetService = new DatasetService();
export function getDatasetService(): DatasetService {
  return defaultDatasetService;
}
