import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDatabase } from '../../src/server/database';
import { DatasetService } from '../../src/server/datasets/service';
import { unseenWorkbook } from '../helpers/unseen-workbook';

describe('Q3 Product Acceptance: SQLite Restart & Persistent Storage Durability', () => {
  it('survives process / connection reload without data corruption or loss', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'processlens-db-test-'));
    const dbPath = path.join(tempDir, 'acceptance.db');

    let datasetId: string;

    // Session 1: Create DB, import unseen workbook, save state, and close connection
    {
      const db1 = createDatabase(dbPath);
      try {
        const service1 = new DatasetService(() => db1);
        const report = await service1.importWorkbook(await unseenWorkbook(), {
          name: 'Persistent Intake',
          scenario: 'it-incident',
        });
        expect(report.status).toBe('ready');
        datasetId = report.datasetId!;
        expect(datasetId).toBeDefined();

        const snap1 = await service1.getDatasetSnapshot(datasetId);
        expect(snap1).not.toBeNull();
        expect(snap1!.snapshot.cases).toHaveLength(4);
      } finally {
        db1.close();
      }
    }

    // Session 2: Reopen the SQLite file from disk, simulate server restart
    {
      const db2 = createDatabase(dbPath);
      try {
        const service2 = new DatasetService(() => db2);

        // Datasets list must persist
        const datasets = await service2.listDatasets();
        expect(datasets.some((d) => d.datasetId === datasetId)).toBe(true);

        // Snapshot must be completely intact
        const snap2 = await service2.getDatasetSnapshot(datasetId);
        expect(snap2).not.toBeNull();
        expect(snap2!.metadata.name).toBe('Persistent Intake');
        expect(snap2!.metadata.scenario).toBe('it-incident');
        expect(snap2!.snapshot.cases).toHaveLength(4);

        // Case queries must yield exact reconstructed records
        const c123 = await service2.getCase(datasetId, '-123');
        expect(c123).not.toBeNull();
        expect(c123!.result.caseId).toBe('-123');
        expect(c123!.input.caseId).toBe('-123');
        expect(c123!.events).toHaveLength(6);
        expect(c123!.result.activities).toHaveLength(3);

        // Conformance findings must persist
        expect(snap2!.conformance).toBeDefined();
        expect(snap2!.conformance.length).toBeGreaterThan(0);
      } finally {
        db2.close();
        rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });
});
