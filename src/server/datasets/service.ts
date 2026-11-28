import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from '../database';
import type { CaseInput, CaseResult, Event, ImportIssue, ImportResult, NormalizedDataset, Snapshot, SOPStep } from '../../contracts';
import { serverConfig } from '../config';
import { getDatabase, withTransaction } from '../database';
import { extractCohortFilter, filterCases } from './filters';
import { executePipeline, getPipelineHandlers } from './pipeline';
import {
  getDatasetRecord,
  getDatasetRecordByHash,
  getLatestImportForDataset,
  getLatestSnapshotRecord,
  getSnapshotRecord,
  insertDatasetRecord,
  insertImportRecord,
  insertSnapshotRecord,
  listDatasetRecords,
} from './storage';
import type { CaseDetail, CasePage, CohortFilter, DatasetFilters, DatasetMetadata } from './types';

export class OversizedUploadError extends Error {
  constructor(message = 'Upload payload exceeds size limit.') {
    super(message);
    this.name = 'OversizedUploadError';
  }
}

export class InvalidWorkbookError extends Error {
  public issues: ImportIssue[];
  constructor(message: string, issues: ImportIssue[] = []) {
    super(message);
    this.name = 'InvalidWorkbookError';
    this.issues = issues;
  }
}

export class DatasetService {
  constructor(private dbGetter: () => DatabaseSync = getDatabase) {}

  private get db(): DatabaseSync {
    return this.dbGetter();
  }

  public async importWorkbook(
    bytes: Uint8Array,
    options: { scenario: string; fileName?: string }
  ): Promise<ImportResult> {
    const config = serverConfig();
    if (bytes.byteLength > config.maxUploadBytes) {
      throw new OversizedUploadError(`Upload size ${bytes.byteLength} exceeds limit of ${config.maxUploadBytes} bytes`);
    }

    if (!options.scenario || typeof options.scenario !== 'string' || options.scenario.trim().length === 0) {
      throw new Error('Valid scenario identifier is required');
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex');

    // Identity policy: Check if an identical file hash has already been imported successfully
    const existingDataset = getDatasetRecordByHash(this.db, sha256);
    if (existingDataset && existingDataset.status === 'ready') {
      const latestImport = getLatestImportForDataset(this.db, existingDataset.id);
      const issues: ImportIssue[] = latestImport ? JSON.parse(latestImport.validation_json) : [];
      return {
        datasetId: existingDataset.id,
        status: 'ready',
        issues,
      };
    }

    const tempDatasetId = 'ds_' + Date.now().toString(36) + '_' + randomBytes(4).toString('hex');
    const pipelineResult = await executePipeline(bytes, {
      datasetId: tempDatasetId,
      scenario: options.scenario,
      maxUploadBytes: config.maxUploadBytes,
      engineVersion: config.engineVersion,
    });

    const importId = 'imp_' + Date.now().toString(36) + '_' + randomBytes(4).toString('hex');

    return withTransaction(this.db, () => {
      if (!pipelineResult.dataset || pipelineResult.report.status === 'invalid') {
        insertImportRecord(this.db, {
          id: importId,
          dataset_id: null,
          validation_json: JSON.stringify(pipelineResult.report.issues),
          state: 'invalid',
        });
        return pipelineResult.report;
      }

      const dataset = pipelineResult.dataset;
      const snapshot = pipelineResult.snapshot!;
      const datasetId = dataset.datasetId;

      insertDatasetRecord(this.db, {
        id: datasetId,
        sha256,
        scenario: options.scenario,
        imported_at: Date.now(),
        schema_version: config.schemaVersion,
        input_json: JSON.stringify(dataset),
        status: pipelineResult.report.status,
      });

      insertSnapshotRecord(this.db, {
        dataset_id: datasetId,
        engine_version: config.engineVersion,
        result_json: JSON.stringify(snapshot),
        computed_at: Date.now(),
      });

      insertImportRecord(this.db, {
        id: importId,
        dataset_id: datasetId,
        validation_json: JSON.stringify(pipelineResult.report.issues),
        state: pipelineResult.report.status,
      });

      return {
        datasetId,
        status: pipelineResult.report.status,
        issues: pipelineResult.report.issues,
      };
    });
  }

  public saveDatasetAtomic(
    dataset: NormalizedDataset,
    snapshot: Snapshot,
    issues: ImportIssue[] = []
  ): DatasetMetadata {
    const config = serverConfig();
    const datasetId = dataset.datasetId;
    const sha256 = dataset.inputHash || createHash('sha256').update(datasetId).digest('hex');
    const now = Date.now();
    const importId = 'imp_' + now.toString(36) + '_' + randomBytes(4).toString('hex');

    withTransaction(this.db, () => {
      insertDatasetRecord(this.db, {
        id: datasetId,
        sha256,
        scenario: dataset.scenario,
        imported_at: now,
        schema_version: dataset.schemaVersion || config.schemaVersion,
        input_json: JSON.stringify(dataset),
        status: 'ready',
      });

      insertSnapshotRecord(this.db, {
        dataset_id: datasetId,
        engine_version: snapshot.engineVersion || config.engineVersion,
        result_json: JSON.stringify(snapshot),
        computed_at: now,
      });

      insertImportRecord(this.db, {
        id: importId,
        dataset_id: datasetId,
        validation_json: JSON.stringify(issues),
        state: 'ready',
      });
    });

    return this.buildMetadata(
      {
        id: datasetId,
        sha256,
        scenario: dataset.scenario,
        imported_at: now,
        schema_version: dataset.schemaVersion || config.schemaVersion,
        input_json: JSON.stringify(dataset),
        status: 'ready',
      },
      snapshot.engineVersion || config.engineVersion,
      issues
    );
  }

  public async listDatasets(): Promise<DatasetMetadata[]> {
    const rows = listDatasetRecords(this.db);
    const config = serverConfig();

    return rows.map((row) => {
      const latestImport = getLatestImportForDataset(this.db, row.id);
      const issues: ImportIssue[] = latestImport ? JSON.parse(latestImport.validation_json) : [];
      return this.buildMetadata(row, config.engineVersion, issues);
    });
  }

  public async getDatasetMetadata(datasetId: string): Promise<DatasetMetadata | null> {
    const row = getDatasetRecord(this.db, datasetId);
    if (!row) return null;

    const config = serverConfig();
    const latestImport = getLatestImportForDataset(this.db, row.id);
    const issues: ImportIssue[] = latestImport ? JSON.parse(latestImport.validation_json) : [];

    return this.buildMetadata(row, config.engineVersion, issues);
  }

  public async getDatasetSnapshot(
    datasetId: string,
    engineVersion?: string
  ): Promise<{ dataset: NormalizedDataset; snapshot: Snapshot } | null> {
    const row = getDatasetRecord(this.db, datasetId);
    if (!row) return null;

    const targetVersion = engineVersion ?? serverConfig().engineVersion;
    const dataset: NormalizedDataset = JSON.parse(row.input_json);

    const snapshotRow = getSnapshotRecord(this.db, datasetId, targetVersion);
    if (!snapshotRow) {
      // Recompute snapshot when engine version changes
      const handlers = getPipelineHandlers();
      const reconstructedCases = handlers.reconstruct ? handlers.reconstruct(dataset) : [];
      const conformance = handlers.conformance
        ? handlers.conformance(dataset, reconstructedCases)
        : { cases: reconstructedCases, findings: [] };

      const computedSnapshot: Snapshot = {
        datasetId,
        inputHash: dataset.inputHash,
        engineVersion: targetVersion,
        cases: conformance.cases,
        findings: conformance.findings,
      };

      insertSnapshotRecord(this.db, {
        dataset_id: datasetId,
        engine_version: targetVersion,
        result_json: JSON.stringify(computedSnapshot),
        computed_at: Date.now(),
      });

      return { dataset, snapshot: computedSnapshot };
    }

    const snapshot: Snapshot = JSON.parse(snapshotRow.result_json);
    return { dataset, snapshot };
  }

  public async listCases(datasetId: string, filters: DatasetFilters): Promise<CasePage | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;

    const caseInputMap = new Map<string, CaseInput>();
    for (const c of data.dataset.cases) {
      caseInputMap.set(c.caseId, c);
    }

    const filterResult = filterCases(data.snapshot.cases, caseInputMap, filters);
    const cohortFilter = extractCohortFilter(filters);

    return {
      rows: filterResult.rows,
      total: filterResult.total,
      page: filterResult.page,
      pageSize: filterResult.pageSize,
      filter: cohortFilter,
    };
  }

  public async getCaseDetail(datasetId: string, caseId: string): Promise<CaseDetail | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;

    const caseResult = data.snapshot.cases.find((c) => c.caseId === caseId);
    if (!caseResult) return null;

    const caseInput = data.dataset.cases.find((c) => c.caseId === caseId) || null;
    const events: Event[] = data.dataset.events.filter((e) => e.caseId === caseId);
    const sop: SOPStep[] = data.dataset.sop.filter(
      (s) => !caseResult.route || caseResult.route === 'Unknown' || s.route === caseResult.route
    );

    const latestImport = getLatestImportForDataset(this.db, datasetId);
    const allIssues: ImportIssue[] = latestImport ? JSON.parse(latestImport.validation_json) : [];
    const relevantIssues = allIssues.filter(
      (iss) => (iss.row !== null && events.some((e) => e.sourceRow === iss.row)) || iss.message.includes(caseId)
    );

    const findings = data.snapshot.findings.filter((f) => f.caseId === caseId);

    return {
      caseId,
      datasetId,
      result: caseResult,
      input: caseInput,
      events,
      sop,
      issues: relevantIssues,
      findings,
      conformance: {
        flags: caseResult.flags,
        evidenceIds: caseResult.evidenceIds,
        dataQuality: caseResult.dataQuality,
      },
      metadata: {
        datasetId,
        schemaVersion: data.dataset.schemaVersion,
        engineVersion: data.snapshot.engineVersion,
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
    cohortFilter: CohortFilter;
  } | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;

    const caseInputMap = new Map<string, CaseInput>();
    for (const c of data.dataset.cases) {
      caseInputMap.set(c.caseId, c);
    }

    const filterResult = filterCases(data.snapshot.cases, caseInputMap, {
      ...filter,
      page: 1,
      pageSize: 100000,
    });

    const matchingCaseIdSet = new Set(filterResult.allMatching.map((c) => c.caseId));
    const matchingEvents = data.dataset.events.filter((e) => matchingCaseIdSet.has(e.caseId));

    return {
      dataset: data.dataset,
      snapshot: data.snapshot,
      cases: filterResult.allMatching,
      matchingEvents,
      cohortFilter: filter,
    };
  }

  private buildMetadata(
    row: { id: string; sha256: string; scenario: string; imported_at: number; schema_version: string; input_json: string; status: string },
    defaultEngineVersion: string,
    issues: ImportIssue[]
  ): DatasetMetadata {
    let casesCount = 0;
    let eventsCount = 0;
    let completedCount = 0;
    let inProgressCount = 0;
    let unknownCount = 0;

    try {
      const parsed: NormalizedDataset = JSON.parse(row.input_json);
      eventsCount = parsed.events?.length ?? 0;
      casesCount = parsed.cases?.length ?? 0;

      for (const c of parsed.cases || []) {
        if (c.status === 'Completed') completedCount++;
        else if (c.status === 'In progress') inProgressCount++;
        else unknownCount++;
      }
    } catch {
      // json parse fallback
    }

    const latestSnap = getLatestSnapshotRecord(this.db, row.id);
    const engineVersion = latestSnap?.engine_version ?? defaultEngineVersion;

    return {
      id: row.id,
      datasetId: row.id,
      name: `${row.scenario} (${row.id})`,
      sha256: row.sha256,
      scenario: row.scenario,
      importedAt: row.imported_at,
      importedAtMs: row.imported_at,
      schemaVersion: row.schema_version,
      engineVersion,
      status: row.status as 'ready' | 'partial' | 'invalid',
      counts: {
        cases: casesCount,
        events: eventsCount,
        completed: completedCount,
        inProgress: inProgressCount,
        unknown: unknownCount,
      },
      health: {
        datasetId: row.id,
        status: row.status === 'invalid' ? 'invalid' : 'ready',
        issues,
      },
    };
  }
}

export const defaultDatasetService = new DatasetService();
