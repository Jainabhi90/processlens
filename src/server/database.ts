import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { serverConfig } from './config';

function getDatabaseSyncConstructor(): typeof DatabaseSyncType {
  if (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function') {
    const mod = process.getBuiltinModule('node:sqlite');
    if (mod && (mod as unknown as { DatabaseSync: typeof DatabaseSyncType }).DatabaseSync) {
      return (mod as unknown as { DatabaseSync: typeof DatabaseSyncType }).DatabaseSync;
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('node:sqlite').DatabaseSync;
}

const DatabaseSync = getDatabaseSyncConstructor();
export type DatabaseSync = DatabaseSyncType;
export { DatabaseSync };

let database: DatabaseSyncType | undefined;

export function initializeDatabase(connection: DatabaseSyncType): DatabaseSyncType {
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
  return connection;
}

export function createDatabase(location: string = ':memory:'): DatabaseSyncType {
  const connection = new DatabaseSync(location);
  return initializeDatabase(connection);
}

export function setDatabase(db: DatabaseSyncType | undefined): void {
  database = db;
}

export function closeDatabase(): void {
  if (database) {
    try {
      database.close();
    } finally {
      database = undefined;
    }
  }
}

export function withTransaction<T>(db: DatabaseSyncType, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

export function getDatabase(): DatabaseSyncType {
  if (database) return database;
  const { dataDir } = serverConfig();
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const connection = new DatabaseSync(join(dataDir, 'processlens.sqlite'));
  try {
    initializeDatabase(connection);
    database = connection;
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}
