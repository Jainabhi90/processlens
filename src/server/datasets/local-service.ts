import { createHash, randomUUID } from 'node:crypto';
import { getExampleDataset } from '../examples/dataset';
import { EXAMPLE_DATASET_ID } from '../examples/workbook';
import type { DatabaseSync } from 'node:sqlite';
import type { CaseDetail, CaseResult, CohortFilter, ConformanceResult, DatasetFilters, DatasetMetadata, DatasetService as CanonicalDatasetService, DatasetSnapshot, DeepReadonly, ImportResult, NormalizedDataset, Scenario, Snapshot } from '../../contracts';
import { ENGINE_VERSION, SCHEMA_VERSION, scenarioSchema } from '../../contracts';
import { serverConfig } from '../config';
import { getDatabase, withTransaction } from '../database';
import { extractCohortFilter, filterCases } from './filters';
import { executeProductionPipeline, analyzeDataset } from './pipeline';
import { findDatasetByDeduplication, getDatasetRecord, getLatestImportForDataset, getSnapshotRecord, insertDatasetRecord, insertImportRecord, insertSnapshotRecord, listDatasetRecords } from './storage';
import type { DatasetRow } from './storage';

export class OversizedUploadError extends Error {}

function storedHealth(db: DatabaseSync, row: DatasetRow, dataset: NormalizedDataset): ImportResult {
  const record = getLatestImportForDataset(db, row.id);
  if (record?.report_json) return JSON.parse(record.report_json);
  // Legacy databases did not retain raw/quarantine counters. Do not claim an exact count.
  const issues = record ? JSON.parse(record.validation_json) : dataset.issues;
  return { datasetId: row.id, status: 'partial', counts: { rawEvents: dataset.events.length, accepted: dataset.events.length, ignored: 0, quarantined: 0, cases: dataset.cases.length }, issues: [...issues, { code: 'LEGACY_IMPORT_HEALTH', severity: 'warning', sheet: 'System', row: null, caseId: null, eventIds: [], message: 'Legacy import health counters were not retained; reimport the original workbook for exact reconciliation.' }] };
}

export class DatasetService implements CanonicalDatasetService {
  constructor(private dbGetter: () => DatabaseSync = getDatabase, private includeExample = false) {}
  private get db() { return this.dbGetter(); }

  async importWorkbook(bytes: Uint8Array, options: { name: string; scenario: Scenario }): Promise<ImportResult> {
    const config = serverConfig();
    if (bytes.byteLength > config.maxUploadBytes) throw new OversizedUploadError('Upload exceeds the configured size limit.');
    const scenario = scenarioSchema.parse(options.scenario);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const existing = findDatasetByDeduplication(this.db, hash, scenario, SCHEMA_VERSION);
    if (existing && getSnapshotRecord(this.db, existing.id, ENGINE_VERSION)) {
      const old = getLatestImportForDataset(this.db, existing.id);
      if (old?.report_json) return JSON.parse(old.report_json);
    }
    const datasetId = 'ds_' + randomUUID();
    const result = await executeProductionPipeline(bytes, { datasetId, ...options, scenario, ...config });
    if (!result.dataset || !result.snapshot || result.report.status === 'rejected') {
      insertImportRecord(this.db, { id: 'imp_' + randomUUID(), dataset_id: null, validation_json: JSON.stringify(result.report.issues), report_json: JSON.stringify(result.report), state: 'rejected' });
      return result.report;
    }
    this.saveDatasetAtomic(result.dataset, result.snapshot, result.conformance, result.report, options.name);
    return result.report;
  }

  saveDatasetAtomic(dataset: DeepReadonly<NormalizedDataset>, snapshot: DeepReadonly<Snapshot>, conformance: DeepReadonly<ConformanceResult[]> = [], health?: ImportResult, name = ''): DatasetMetadata {
    if (dataset.datasetId !== snapshot.datasetId || dataset.inputHash !== snapshot.inputHash) throw new Error('Snapshot identity mismatch.');
    const report: ImportResult = health ?? { datasetId: dataset.datasetId, status: 'ready', counts: { rawEvents: dataset.events.length, accepted: dataset.events.length, ignored: 0, quarantined: 0, cases: dataset.cases.length }, issues: dataset.issues.map(i => ({ ...i, eventIds: [...i.eventIds] })) };
    if (report.status === 'rejected' || report.datasetId !== dataset.datasetId) throw new Error('Invalid import health identity.');
    const row: DatasetRow = { id: dataset.datasetId, sha256: dataset.inputHash, scenario: dataset.scenario, imported_at: Date.now(), schema_version: dataset.schemaVersion, input_json: JSON.stringify(dataset), status: report.status, name };
    withTransaction(this.db, () => {
      insertDatasetRecord(this.db, row);
      insertSnapshotRecord(this.db, { dataset_id: row.id, engine_version: snapshot.engineVersion, result_json: JSON.stringify(snapshot), conformance_json: JSON.stringify(conformance), computed_at: Date.now() });
      insertImportRecord(this.db, { id: 'imp_' + randomUUID(), dataset_id: row.id, validation_json: JSON.stringify(report.issues), report_json: JSON.stringify(report), state: report.status });
    });
    return this.metadata(row, dataset, report, snapshot.engineVersion);
  }

  async listDatasets(): Promise<DatasetMetadata[]> {
    const rows = listDatasetRecords(this.db).map(row => {
      const dataset: NormalizedDataset = JSON.parse(row.input_json);
      return this.metadata(row, dataset, storedHealth(this.db, row, dataset), ENGINE_VERSION);
    });
    return this.includeExample ? [...rows, (await getExampleDataset()).metadata] : rows;
  }

  async getDatasetSnapshot(datasetId: string, engineVersion = ENGINE_VERSION): Promise<DeepReadonly<DatasetSnapshot> | null> {
    if (this.includeExample && datasetId === EXAMPLE_DATASET_ID) return engineVersion === ENGINE_VERSION ? getExampleDataset() : null;
    const row = getDatasetRecord(this.db, datasetId);
    if (!row) return null;
    const dataset: NormalizedDataset = JSON.parse(row.input_json);
    let record = getSnapshotRecord(this.db, datasetId, engineVersion);
    if (!record) {
      if (engineVersion !== ENGINE_VERSION) return null;
      const analyzed = analyzeDataset(dataset);
      withTransaction(this.db, () => insertSnapshotRecord(this.db, { dataset_id: datasetId, engine_version: ENGINE_VERSION, result_json: JSON.stringify(analyzed.snapshot), conformance_json: JSON.stringify(analyzed.conformance), computed_at: Date.now() }));
      record = getSnapshotRecord(this.db, datasetId, ENGINE_VERSION)!;
    }
    const snapshot: Snapshot = JSON.parse(record.result_json);
    const conformance: ConformanceResult[] = JSON.parse(record.conformance_json ?? '[]');
    const health = storedHealth(this.db, row, dataset);
    return { metadata: this.metadata(row, dataset, health, snapshot.engineVersion), dataset, snapshot, conformance };
  }

  async listCases(datasetId: string, filters: DatasetFilters) {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;
    const result = filterCases(data.snapshot.cases, new Map(data.dataset.cases.map(c => [c.caseId, c])), filters);
    return { rows: result.rows, total: result.total, page: result.page, pageSize: result.pageSize, filter: extractCohortFilter(filters) };
  }

  async getCase(datasetId: string, caseId: string): Promise<CaseDetail | null> {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;
    const result = data.snapshot.cases.find(c => c.caseId === caseId);
    const input = data.dataset.cases.find(c => c.caseId === caseId);
    if (!result || !input) return null;
    const eventIds = new Set(data.dataset.events.filter(e => e.caseId === caseId).map(e => e.eventId));
    const conformance = data.conformance.find(c => c.caseId === caseId);
    // Old snapshots without conformance must not invent a conforming verdict.
    const detail = { result, input, events: data.dataset.events.filter(e => e.caseId === caseId), sop: data.dataset.sop.filter(s => s.route === result.route), issues: data.dataset.issues.filter(i => i.caseId === caseId || (i.caseId === null && (i.eventIds.some(id => eventIds.has(id)) || (i.severity === 'fatal' && i.eventIds.length === 0)))), conformance: conformance ?? { caseId, route: result.route, expectedPath: [], observedPath: result.completedPath, applicableRuleIds: [], flags: ['EVIDENCE_GAP'], evidenceIds: result.evidenceIds, quality: 'partial', verdict: 'unknown', findings: [], limitations: ['Legacy snapshot has no retained conformance evaluation.'] } };
    return structuredClone(detail) as CaseDetail;
  }

  async getFilteredDataset(datasetId: string, filter: CohortFilter) {
    const data = await this.getDatasetSnapshot(datasetId);
    if (!data) return null;
    const result = filterCases(data.snapshot.cases, new Map(data.dataset.cases.map(c => [c.caseId, c])), { ...filter, page: 1, pageSize: 100 });
    const ids = new Set(result.allMatching.map(c => c.caseId));
    return { ...structuredClone(data), cases: result.allMatching as CaseResult[], matchingEvents: data.dataset.events.filter(e => ids.has(e.caseId)), cohortFilter: filter };
  }

  private metadata(row: DatasetRow, dataset: DeepReadonly<NormalizedDataset>, health: ImportResult, engineVersion: string): DatasetMetadata {
    return { datasetId: row.id, name: row.name || row.scenario, inputHash: row.sha256, scenario: scenarioSchema.parse(row.scenario), importedAtMs: row.imported_at, schemaVersion: row.schema_version, engineVersion, status: health.status === 'ready' ? 'ready' : 'partial', counts: { cases: dataset.cases.length, events: dataset.events.length, completed: dataset.cases.filter(c => c.status === 'Completed').length, inProgress: dataset.cases.filter(c => c.status === 'In progress').length, unknown: dataset.cases.filter(c => c.status === 'Unknown').length }, health };
  }
}

