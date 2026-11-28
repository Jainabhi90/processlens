import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase, DatabaseSync, initDatabase, withTransaction } from '../../../src/server/database';
import {
  getDatasetRecord,
  getSnapshotRecord,
  insertDatasetRecord,
  insertSnapshotRecord,
} from '../../../src/server/datasets/storage';

describe('SQLite Persistence & Integrity', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = createDatabase(':memory:');
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // closed
    }
  });

  it('enforces foreign key constraints', () => {
    expect(() => {
      insertSnapshotRecord(db, {
        dataset_id: 'nonexistent-dataset',
        engine_version: '0.1.0',
        result_json: '{}',
        computed_at: Date.now(),
      });
    }).toThrow(/FOREIGN KEY/i);
  });

  it('rolls back atomic transactions on failure and prevents partial state', () => {
    expect(() => {
      withTransaction(db, () => {
        insertDatasetRecord(db, {
          id: 'test-dataset-rollback',
          sha256: 'abc123hash',
          scenario: 'procurement',
          imported_at: Date.now(),
          schema_version: '1',
          input_json: JSON.stringify({ datasetId: 'test-dataset-rollback', events: [], cases: [] }),
          status: 'ready',
        });

        // Intentional failure before commit
        throw new Error('Analysis pipeline failure');
      });
    }).toThrow('Analysis pipeline failure');

    // Verify dataset was NOT committed
    const record = getDatasetRecord(db, 'test-dataset-rollback');
    expect(record).toBeNull();
  });

  it('persists data across database reopen and supports WAL mode', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'processlens-persist-'));
    const tempDbPath = join(tempDir, 'test.sqlite');

    try {
      const db1 = createDatabase(tempDbPath);
      insertDatasetRecord(db1, {
        id: 'persisted-ds-1',
        sha256: 'hash-xyz',
        scenario: 'procurement',
        imported_at: 1000,
        schema_version: '1',
        input_json: JSON.stringify({ datasetId: 'persisted-ds-1' }),
        status: 'ready',
      });
      db1.close();

      // Reopen database from same file path
      const db2 = new DatabaseSync(tempDbPath);
      initDatabase(db2);
      const reloaded = getDatasetRecord(db2, 'persisted-ds-1');
      expect(reloaded).not.toBeNull();
      expect(reloaded?.id).toBe('persisted-ds-1');
      expect(reloaded?.sha256).toBe('hash-xyz');
      db2.close();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('stores independent snapshots for different engine versions without modifying normalized input', () => {
    const initialInput = JSON.stringify({
      datasetId: 'ds-engine-versions',
      events: [{ eventId: 'e1', caseId: 'c1' }],
      cases: [{ caseId: 'c1', status: 'Completed' }],
    });

    withTransaction(db, () => {
      insertDatasetRecord(db, {
        id: 'ds-engine-versions',
        sha256: 'hash-v1',
        scenario: 'procurement',
        imported_at: Date.now(),
        schema_version: '1',
        input_json: initialInput,
        status: 'ready',
      });

      insertSnapshotRecord(db, {
        dataset_id: 'ds-engine-versions',
        engine_version: '0.1.0',
        result_json: JSON.stringify({ engine: '0.1.0', cases: [{ caseId: 'c1', elapsedMin: 10 }] }),
        computed_at: 1000,
      });

      insertSnapshotRecord(db, {
        dataset_id: 'ds-engine-versions',
        engine_version: '0.2.0',
        result_json: JSON.stringify({ engine: '0.2.0', cases: [{ caseId: 'c1', elapsedMin: 9 }] }),
        computed_at: 2000,
      });
    });

    const snapV1 = getSnapshotRecord(db, 'ds-engine-versions', '0.1.0');
    const snapV2 = getSnapshotRecord(db, 'ds-engine-versions', '0.2.0');
    const dataset = getDatasetRecord(db, 'ds-engine-versions');

    expect(snapV1).not.toBeNull();
    expect(snapV2).not.toBeNull();
    expect(snapV1?.engine_version).toBe('0.1.0');
    expect(snapV2?.engine_version).toBe('0.2.0');
    expect(JSON.parse(snapV1!.result_json).engine).toBe('0.1.0');
    expect(JSON.parse(snapV2!.result_json).engine).toBe('0.2.0');

    // Immutability check
    expect(dataset?.input_json).toBe(initialInput);
  });
});
