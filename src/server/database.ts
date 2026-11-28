import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { serverConfig } from './config';

const nodeRequire = createRequire(import.meta.url);
const sqliteModule = nodeRequire('node:sqlite') as typeof import('node:sqlite');
export const DatabaseSync = sqliteModule.DatabaseSync;
export type DatabaseSync = InstanceType<typeof sqliteModule.DatabaseSync>;

let activeDatabase: DatabaseSync | undefined;

export function initDatabase(connection: DatabaseSync): DatabaseSync {
  connection.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      sha256 TEXT NOT NULL,
      scenario TEXT NOT NULL,
      imported_at INTEGER NOT NULL,
      schema_version TEXT NOT NULL,
      input_json TEXT NOT NULL,
      status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS snapshots (
      dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
      engine_version TEXT NOT NULL,
      result_json TEXT NOT NULL,
      computed_at INTEGER NOT NULL,
      PRIMARY KEY (dataset_id, engine_version)
    );

    CREATE TABLE IF NOT EXISTS imports (
      id TEXT PRIMARY KEY,
      dataset_id TEXT REFERENCES datasets(id) ON DELETE CASCADE,
      validation_json TEXT NOT NULL,
      state TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_datasets_sha256 ON datasets(sha256);
    CREATE INDEX IF NOT EXISTS idx_datasets_imported_at ON datasets(imported_at DESC);
    CREATE INDEX IF NOT EXISTS idx_snapshots_dataset ON snapshots(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_imports_dataset ON imports(dataset_id);
  `);
  return connection;
}

export function createDatabase(dbPath?: string): DatabaseSync {
  if (dbPath === ':memory:') {
    const memDb = new DatabaseSync(':memory:');
    return initDatabase(memDb);
  }
  const targetPath = dbPath ?? join(serverConfig().dataDir, 'processlens.sqlite');
  const targetDir = dirname(targetPath);
  if (targetDir && targetDir !== '.') {
    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
  }
  const connection = new DatabaseSync(targetPath);
  return initDatabase(connection);
}

export function getDatabase(): DatabaseSync {
  if (activeDatabase) return activeDatabase;
  const { dataDir } = serverConfig();
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const connection = new DatabaseSync(join(dataDir, 'processlens.sqlite'));
  try {
    initDatabase(connection);
    activeDatabase = connection;
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}

export function setDatabase(db: DatabaseSync | undefined): void {
  activeDatabase = db;
}

export function closeDatabase(): void {
  if (activeDatabase) {
    try {
      activeDatabase.close();
    } catch {
      // already closed
    }
    activeDatabase = undefined;
  }
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // rollback failed or already aborted
    }
    throw error;
  }
}
