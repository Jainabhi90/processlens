import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DatabaseSync, createDatabase, initDatabase, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { setProductionPipeline } from '../../../src/server/datasets/pipeline';
import { POST } from '../../../src/app/api/v1/datasets/route';
import { GET } from '../../../src/app/api/v1/datasets/[id]/cases/route';
const bytes = readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');
afterEach(() => { setProductionPipeline(); setDatabase(undefined); });
describe('Storage takeover regressions', () => {
  it('retains exact partial health, conformance, names and immutable versions across deduplication', async () => {
    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);
      const original = await service.importWorkbook(bytes, { name: 'Public procurement', scenario: 'procurement' });
      const snapshot = await service.getDatasetSnapshot(original.datasetId!);
      expect(snapshot?.metadata.name).toBe('Public procurement');
      expect(snapshot?.conformance).toHaveLength(125);
      expect(snapshot?.snapshot.cases.filter(c => c.flags.includes('MISSING_MANDATORY'))).toHaveLength(13);
      expect(await service.importWorkbook(bytes, { name: 'Again', scenario: 'procurement' })).toEqual(original);
      expect(await service.listDatasets()).toHaveLength(1);
      expect(() => service.saveDatasetAtomic(structuredClone(snapshot!.dataset), structuredClone(snapshot!.snapshot))).toThrow();
      expect((await service.getDatasetSnapshot(original.datasetId!))?.metadata.health).toEqual(original);
      // Preserve exact raw/quarantine counts instead of reconstructing them from accepted events.
      const health = { ...original, datasetId: 'partial-clone', status: 'partial' as const, counts: { rawEvents: 2025, accepted: 2022, ignored: 1, quarantined: 2, cases: 125 } };
      service.saveDatasetAtomic({ ...structuredClone(snapshot!.dataset), datasetId: 'partial-clone' }, { ...structuredClone(snapshot!.snapshot), datasetId: 'partial-clone' }, structuredClone(snapshot!.conformance), health, 'Partial');
      expect((await service.getDatasetSnapshot('partial-clone'))?.metadata.health).toEqual(health);
      const all = await service.listDatasets();
      expect(all.find(d => d.datasetId === 'partial-clone')?.health).toEqual(health);
    } finally { db.close(); }
  });
  it('migrates old schema without destroying existing data', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`CREATE TABLE datasets(id TEXT PRIMARY KEY, sha256 TEXT NOT NULL, scenario TEXT NOT NULL, imported_at INTEGER NOT NULL, schema_version TEXT NOT NULL, input_json TEXT NOT NULL, status TEXT NOT NULL);
      CREATE TABLE snapshots(dataset_id TEXT NOT NULL, engine_version TEXT NOT NULL, result_json TEXT NOT NULL, computed_at INTEGER NOT NULL, PRIMARY KEY(dataset_id,engine_version));
      CREATE TABLE imports(id TEXT PRIMARY KEY, dataset_id TEXT, validation_json TEXT NOT NULL, state TEXT NOT NULL);
      INSERT INTO datasets VALUES('old','hash','procurement',0,'1','{}','ready');`);
      initDatabase(db);
      expect(db.prepare('SELECT id FROM datasets').get()?.id).toBe('old');
      expect(db.prepare('PRAGMA table_info(snapshots)').all().some(c => c.name === 'conformance_json')).toBe(true);
    } finally { db.close(); }
  });
  it('bounds a chunked multipart stream before form parsing without content length', async () => {
    let canceled = false;
    const stream = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1024 * 1024)); }, cancel() { canceled = true; } });
    const request = new Request('http://localhost/api/v1/datasets', { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=x' }, body: stream, duplex: 'half' } as RequestInit);
    expect((await POST(request)).status).toBe(413);
    expect(canceled).toBe(true);
  });
  it('rejects duplicate filters and never persists ready data with missing handlers', async () => {
    const db = createDatabase(':memory:'); setDatabase(db);
    try {
      const service = new DatasetService(() => db);
      const valid = await service.importWorkbook(bytes, { name: 'Valid', scenario: 'procurement' });
      const duplicate = await GET(new Request('http://localhost/api/v1/datasets/id/cases?q=a&q=b'), { params: Promise.resolve({ id: valid.datasetId! }) });
      expect(duplicate.status).toBe(400);
      setProductionPipeline({});
      expect((await service.importWorkbook(bytes, { name: 'Unavailable', scenario: 'it-incident' })).status).toBe('rejected');
      expect(await service.listDatasets()).toHaveLength(1);
      const response = await GET(new Request('http://localhost/api/v1/datasets/id/cases?q=a&q=b'), { params: Promise.resolve({ id: 'missing' }) });
      // Unknown dataset is isolated before query evaluation.
      expect(response.status).toBe(404);
    } finally { db.close(); }
  });
});
