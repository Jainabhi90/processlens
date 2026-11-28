import { describe, expect, it, vi } from 'vitest';
import { RemoteDatasetService, StorageUnavailableError } from '../../../src/server/datasets/remote-service';
import { buildExampleWorkbook } from '../../../src/server/examples/workbook';
import { getExampleDataset } from '../../../src/server/examples/dataset';
import { EXAMPLE_DATASET_ID } from '../../../src/lib/example';
import { serverConfig } from '../../../src/server/config';

type Row = Record<string, unknown>;
function store() {
  const datasets: Row[] = [];
  const rejected: Row[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    const rows = url.pathname.endsWith('processlens_imports') ? rejected : datasets;
    if (init?.method === 'POST') {
      const row = JSON.parse(String(init.body)) as Row;
      if (!rows.some(r => ['owner_hash', 'input_hash', 'scenario', 'schema_version', 'engine_version'].every(key => r[key] === row[key]))) rows.push(row);
      return new Response(null, { status: 204 });
    }
    const matches = rows.filter(row => [...url.searchParams].every(([key, value]) => !value.startsWith('eq.') || row[key] === value.slice(3)));
    return Response.json(matches);
  });
  const service = (owner: string | null) => new RemoteDatasetService(() => ({ url: 'https://storage.test', key: 'test-server-only-key' }), async () => owner, fetcher);
  return { datasets, rejected, fetcher, service };
}

describe('Durable browser workspaces', () => {
  it('retains the complete analysis atomically and survives a new service instance', async () => {
    const storage = store();
    const bytes = await buildExampleWorkbook(true);
    const result = await storage.service('a'.repeat(64)).importWorkbook(bytes, { scenario: 'procurement', name: 'My workbook.xlsx' });
    expect(result.status).toBe('ready');
    expect(storage.datasets).toHaveLength(1);
    const reopened = await storage.service('a'.repeat(64)).getDatasetSnapshot(result.datasetId!);
    expect(reopened?.metadata.name).toBe('My workbook.xlsx');
    expect(reopened?.metadata.health).toEqual(result);
    // 55 processing + 6 + 60 + 6 + 6 minutes of waiting = 133.
    expect(reopened?.snapshot.cases[0]).toMatchObject({ caseId: 'SAMPLE-001', elapsedMin: 133, elapsedKind: 'final' });
    expect(reopened?.conformance[0].verdict).toBe('conforming');
    expect(reopened?.dataset.sourceRecords.length).toBeGreaterThan(8);
    expect(await storage.service('b'.repeat(64)).getDatasetSnapshot(result.datasetId!)).toBeNull();
    expect((await storage.service('b'.repeat(64)).listDatasets()).map(x => x.datasetId)).toEqual([EXAMPLE_DATASET_ID]);
  });

  it('uses owner-scoped reads, prevents cross-workspace deduplication, and exports the full cohort', async () => {
    const storage = store();
    const bytes = await buildExampleWorkbook();
    const first = await storage.service('a'.repeat(64)).importWorkbook(bytes, { scenario: 'procurement', name: 'First.xlsx' });
    const duplicate = await storage.service('a'.repeat(64)).importWorkbook(bytes, { scenario: 'procurement', name: 'Renamed.xlsx' });
    const secondOwner = await storage.service('b'.repeat(64)).importWorkbook(bytes, { scenario: 'procurement', name: 'Second.xlsx' });
    expect(duplicate.datasetId).toBe(first.datasetId);
    expect(secondOwner.datasetId).not.toBe(first.datasetId);
    expect(storage.datasets).toHaveLength(2);
    const cohort = await storage.service('a'.repeat(64)).getFilteredDataset(first.datasetId!, { priority: 'High' });
    expect(cohort?.cases).toHaveLength(12);
    expect(cohort?.matchingEvents.every(e => cohort.cases.some(c => c.caseId === e.caseId))).toBe(true);
    for (const [input, init] of storage.fetcher.mock.calls) {
      if (!init?.method) expect(new URL(String(input)).searchParams.get('owner_hash')).toMatch(/^eq\.[ab]{64}$/);
      expect(new Headers(init?.headers).get('apikey')).toBe('test-server-only-key');
      expect(String(input)).not.toContain('test-server-only-key');
    }
  });

  it('does not expose uploaded workbooks without a workspace cookie', async () => {
    const storage = store();
    expect(await storage.service(null).getDatasetSnapshot('ds_00000000-0000-0000-0000-000000000000')).toBeNull();
    expect((await storage.service(null).listDatasets()).map(x => x.datasetId)).toEqual([EXAMPLE_DATASET_ID]);
    expect(storage.fetcher).not.toHaveBeenCalled();
  });

  it('does not return a success if durable persistence fails', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([])).mockResolvedValue(new Response(null, { status: 503 }));
    const service = new RemoteDatasetService(() => ({ url: 'https://storage.test', key: 'secret' }), async () => 'a'.repeat(64), request);
    await expect(service.importWorkbook(await buildExampleWorkbook(true), { scenario: 'procurement', name: 'Upload.xlsx' })).rejects.toBeInstanceOf(StorageUnavailableError);
  });

  it('fails closed on a storage outage and keeps explicit sample access separate', async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new Error('secret backend error'));
    const service = new RemoteDatasetService(() => ({ url: 'https://storage.test', key: 'secret' }), async () => 'a'.repeat(64), request);
    await expect(service.listDatasets()).rejects.toThrow('Your workspace could not be reached.');
    expect((await service.getDatasetSnapshot(EXAMPLE_DATASET_ID))?.metadata.name).toBe('Sample · Procurement');
    expect(await service.getDatasetSnapshot(EXAMPLE_DATASET_ID, 'unknown-engine')).toBeNull();
  });

  it('retains rejected import reports without publishing a ready dataset', async () => {
    const storage = store();
    const result = await storage.service('a'.repeat(64)).importWorkbook(new Uint8Array([1, 2, 3]), { scenario: 'procurement', name: 'Invalid.xlsx' });
    expect(result.status).toBe('rejected');
    expect(result.datasetId).toBeNull();
    expect(storage.datasets).toHaveLength(0);
    expect(storage.rejected[0].report).toEqual(result);
  });

  it('produces reproducible downloadable workbooks and returns isolated sample snapshots', async () => {
    const first = await buildExampleWorkbook();
    const second = await buildExampleWorkbook();
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
    const sample = await getExampleDataset();
    expect(sample.metadata.counts).toEqual({ cases: 36, events: 252, completed: 30, inProgress: 6, unknown: 0 });
    expect(sample.conformance.filter(c => c.verdict === 'control-gap')).toHaveLength(3);
    sample.dataset.events.length = 0;
    expect((await getExampleDataset()).dataset.events).toHaveLength(252);
  });

  it('caps direct Vercel uploads below the platform request-body limit', () => {
    expect(serverConfig({ VERCEL: '1', MAX_UPLOAD_MB: '10' }).maxUploadBytes).toBe(4 * 1024 * 1024);
    expect(serverConfig({}).maxUploadBytes).toBe(10 * 1024 * 1024);
  });
});
