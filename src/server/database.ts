import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serverConfig } from './config';

let database: DatabaseSync | undefined;
export function getDatabase() {
  if (database) return database;
  const { dataDir } = serverConfig();
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const connection = new DatabaseSync(join(dataDir, 'processlens.sqlite'));
  try {
    connection.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY, sha256 TEXT NOT NULL, scenario TEXT NOT NULL,
        imported_at INTEGER NOT NULL, schema_version TEXT NOT NULL,
        input_json TEXT NOT NULL, status TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS snapshots (
        dataset_id TEXT NOT NULL REFERENCES datasets(id), engine_version TEXT NOT NULL,
        result_json TEXT NOT NULL, computed_at INTEGER NOT NULL,
        PRIMARY KEY (dataset_id, engine_version)
      );
      CREATE TABLE IF NOT EXISTS imports (
        id TEXT PRIMARY KEY, dataset_id TEXT REFERENCES datasets(id),
        validation_json TEXT NOT NULL, state TEXT NOT NULL
      );
    `);
    database = connection;
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}
