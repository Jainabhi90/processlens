import type { DatabaseSync } from '../database';
import { CANONICAL_ENGINE_VERSION } from '../../contracts';

export type DatasetRow = {
  id: string;
  sha256: string;
  scenario: string;
  imported_at: number;
  schema_version: string;
  input_json: string;
  status: string;
};

export type SnapshotRow = {
  dataset_id: string;
  engine_version: string;
  result_json: string;
  computed_at: number;
};

export type ImportRow = {
  id: string;
  dataset_id: string | null;
  validation_json: string;
  state: string;
};

export function insertDatasetRecord(db: DatabaseSync, row: DatasetRow): void {
  const stmt = db.prepare(`
    INSERT INTO datasets (id, sha256, scenario, imported_at, schema_version, input_json, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      sha256 = excluded.sha256,
      scenario = excluded.scenario,
      imported_at = excluded.imported_at,
      schema_version = excluded.schema_version,
      input_json = excluded.input_json,
      status = excluded.status
  `);
  stmt.run(row.id, row.sha256, row.scenario, row.imported_at, row.schema_version, row.input_json, row.status);
}

export function getDatasetRecord(db: DatabaseSync, id: string): DatasetRow | null {
  const stmt = db.prepare(`
    SELECT id, sha256, scenario, imported_at, schema_version, input_json, status
    FROM datasets
    WHERE id = ?
  `);
  const result = stmt.get(id);
  return (result as unknown as DatasetRow) || null;
}

export function listDatasetRecords(db: DatabaseSync): DatasetRow[] {
  const stmt = db.prepare(`
    SELECT id, sha256, scenario, imported_at, schema_version, input_json, status
    FROM datasets
    ORDER BY imported_at DESC
  `);
  return stmt.all() as unknown as DatasetRow[];
}

export function insertSnapshotRecord(db: DatabaseSync, row: SnapshotRow): void {
  const stmt = db.prepare(`
    INSERT INTO snapshots (dataset_id, engine_version, result_json, computed_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(dataset_id, engine_version) DO UPDATE SET
      result_json = excluded.result_json,
      computed_at = excluded.computed_at
  `);
  stmt.run(row.dataset_id, row.engine_version, row.result_json, row.computed_at);
}

export function getSnapshotRecord(
  db: DatabaseSync,
  datasetId: string,
  engineVersion: string
): SnapshotRow | null {
  const stmt = db.prepare(`
    SELECT dataset_id, engine_version, result_json, computed_at
    FROM snapshots
    WHERE dataset_id = ? AND engine_version = ?
  `);
  const result = stmt.get(datasetId, engineVersion);
  return (result as unknown as SnapshotRow) || null;
}

/**
 * Selects snapshot record using the canonical engine-version rule:
 * 1. If a snapshot matching the preferred engine version (default CANONICAL_ENGINE_VERSION) exists, select it.
 * 2. If no exact match exists, fallback to the latest computed snapshot for that dataset.
 */
export function getCanonicalSnapshotRecord(
  db: DatabaseSync,
  datasetId: string,
  preferredVersion: string = CANONICAL_ENGINE_VERSION
): SnapshotRow | null {
  const preferred = getSnapshotRecord(db, datasetId, preferredVersion);
  if (preferred) {
    return preferred;
  }

  const fallbackStmt = db.prepare(`
    SELECT dataset_id, engine_version, result_json, computed_at
    FROM snapshots
    WHERE dataset_id = ?
    ORDER BY computed_at DESC
    LIMIT 1
  `);
  const result = fallbackStmt.get(datasetId);
  return (result as unknown as SnapshotRow) || null;
}

export function insertImportRecord(db: DatabaseSync, row: ImportRow): void {
  const stmt = db.prepare(`
    INSERT INTO imports (id, dataset_id, validation_json, state)
    VALUES (?, ?, ?, ?)
  `);
  stmt.run(row.id, row.dataset_id, row.validation_json, row.state);
}

export function getLatestImportForDataset(db: DatabaseSync, datasetId: string): ImportRow | null {
  const stmt = db.prepare(`
    SELECT id, dataset_id, validation_json, state
    FROM imports
    WHERE dataset_id = ?
    ORDER BY id DESC
    LIMIT 1
  `);
  const result = stmt.get(datasetId);
  return (result as unknown as ImportRow) || null;
}
