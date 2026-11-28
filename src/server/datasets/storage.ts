import type { DatabaseSync } from 'node:sqlite';

export type DatasetRow = {
  id: string;
  sha256: string;
  scenario: string;
  imported_at: number;
  schema_version: string;
  input_json: string;
  status: string;
  name?: string;
};

export type SnapshotRow = {
  dataset_id: string;
  engine_version: string;
  result_json: string;
  conformance_json?: string;
  computed_at: number;
};

export type ImportRow = {
  id: string;
  dataset_id: string | null;
  validation_json: string;
  state: string;
  report_json?: string | null;
};

export function insertDatasetRecord(db: DatabaseSync, row: DatasetRow): void {
  const stmt = db.prepare(`
    INSERT INTO datasets (id, sha256, scenario, imported_at, schema_version, input_json, status, name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(row.id, row.sha256, row.scenario, row.imported_at, row.schema_version, row.input_json, row.status, row.name ?? '');
}

export function getDatasetRecord(db: DatabaseSync, id: string): DatasetRow | null {
  const stmt = db.prepare(`
    SELECT id, sha256, scenario, imported_at, schema_version, input_json, status, name
    FROM datasets
    WHERE id = ?
  `);
  const result = stmt.get(id);
  return (result as unknown as DatasetRow) || null;
}

export function findDatasetByDeduplication(
  db: DatabaseSync,
  sha256: string,
  scenario: string,
  schemaVersion: string
): DatasetRow | null {
  const stmt = db.prepare(`
    SELECT id, sha256, scenario, imported_at, schema_version, input_json, status, name
    FROM datasets
    WHERE sha256 = ? AND scenario = ? AND schema_version = ? AND status IN ('ready', 'partial')
    ORDER BY imported_at DESC
    LIMIT 1
  `);
  const result = stmt.get(sha256, scenario, schemaVersion);
  return (result as unknown as DatasetRow) || null;
}

export function listDatasetRecords(db: DatabaseSync): DatasetRow[] {
  const stmt = db.prepare(`
    SELECT id, sha256, scenario, imported_at, schema_version, input_json, status, name
    FROM datasets
    ORDER BY imported_at DESC
  `);
  return stmt.all() as unknown as DatasetRow[];
}

export function insertSnapshotRecord(db: DatabaseSync, row: SnapshotRow): void {
  const stmt = db.prepare(`
    INSERT INTO snapshots (dataset_id, engine_version, result_json, conformance_json, computed_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(row.dataset_id, row.engine_version, row.result_json, row.conformance_json ?? '[]', row.computed_at);
}

export function getSnapshotRecord(db: DatabaseSync, datasetId: string, engineVersion: string): SnapshotRow | null {
  const stmt = db.prepare(`
    SELECT dataset_id, engine_version, result_json, conformance_json, computed_at
    FROM snapshots
    WHERE dataset_id = ? AND engine_version = ?
  `);
  const result = stmt.get(datasetId, engineVersion);
  return (result as unknown as SnapshotRow) || null;
}

export function getLatestSnapshotRecord(db: DatabaseSync, datasetId: string): SnapshotRow | null {
  const stmt = db.prepare(`
    SELECT dataset_id, engine_version, result_json, conformance_json, computed_at
    FROM snapshots
    WHERE dataset_id = ?
    ORDER BY computed_at DESC
    LIMIT 1
  `);
  const result = stmt.get(datasetId);
  return (result as unknown as SnapshotRow) || null;
}

export function insertImportRecord(db: DatabaseSync, row: ImportRow): void {
  const stmt = db.prepare(`
    INSERT INTO imports (id, dataset_id, validation_json, state, report_json)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(row.id, row.dataset_id, row.validation_json, row.state, row.report_json ?? null);
}

export function getImportRecord(db: DatabaseSync, id: string): ImportRow | null {
  const stmt = db.prepare(`
    SELECT id, dataset_id, validation_json, state, report_json
    FROM imports
    WHERE id = ?
  `);
  const result = stmt.get(id);
  return (result as unknown as ImportRow) || null;
}

export function getLatestImportForDataset(db: DatabaseSync, datasetId: string): ImportRow | null {
  const stmt = db.prepare(`
    SELECT id, dataset_id, validation_json, state, report_json
    FROM imports
    WHERE dataset_id = ?
    ORDER BY id DESC
    LIMIT 1
  `);
  const result = stmt.get(datasetId);
  return (result as unknown as ImportRow) || null;
}
