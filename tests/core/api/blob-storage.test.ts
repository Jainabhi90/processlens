import { describe, expect, it } from 'vitest';
import { BlobDatasetService, type PrivateDocumentStore } from '../../../src/server/datasets/blob-service';
import { buildExampleWorkbook } from '../../../src/server/examples/workbook';
import { StorageUnavailableError } from '../../../src/server/datasets/remote-service';

function setup() {
  const data = new Map<string, unknown>();
  let failMetadata = false;
  const store: PrivateDocumentStore = {
    async read<T>(path: string) { return structuredClone(data.get(path) ?? null) as T | null; },
    async write(path, value) {
      if (failMetadata && path.includes('/metadata/')) throw new Error('unavailable');
      if (data.has(path)) throw new Error('already exists');
      data.set(path, structuredClone(value));
    },
    async paths(prefix) { return [...data.keys()].filter(path => path.startsWith(prefix)); },
  };
  return { data, store, fail: (value: boolean) => { failMetadata = value; },
    service: (owner = 'a'.repeat(64)) => new BlobDatasetService(store, async () => owner) };
}

describe('Private durable workbook storage', () => {
  it('reopens real analysis, deduplicates identical imports and isolates workspaces', async () => {
    const s = setup(); const bytes = await buildExampleWorkbook();
    const result = await s.service().importWorkbook(bytes, { name: 'My data.xlsx', scenario: 'procurement' });
    expect(result.status).toBe('ready');
    expect((await s.service().listDatasets())[0].datasetId).toBe(result.datasetId);
    const reopened = await s.service().getDatasetSnapshot(result.datasetId!);
    expect(reopened?.metadata.counts).toEqual({ cases:36, events:252, completed:30, inProgress:6, unknown:0 });
    expect(reopened?.conformance.filter(c => c.verdict === 'control-gap')).toHaveLength(3);
    expect((await s.service().getFilteredDataset(result.datasetId!, { priority:'High' }))?.cases).toHaveLength(12);
    expect((await s.service().importWorkbook(bytes, { name:'Renamed.xlsx', scenario:'procurement' })).datasetId).toBe(result.datasetId);
    expect(s.data.size).toBe(2);
    expect(await s.service('b'.repeat(64)).getDatasetSnapshot(result.datasetId!)).toBeNull();
    expect(await s.service().getDatasetSnapshot(result.datasetId!, 'different-engine')).toBeNull();
  });
  it('never publishes half a write; retry repairs the metadata commit', async () => {
    const s = setup(); s.fail(true);
    const bytes = await buildExampleWorkbook(true);
    await expect(s.service().importWorkbook(bytes, {name:'Data.xlsx',scenario:'procurement'})).rejects.toBeInstanceOf(StorageUnavailableError);
    expect((await s.service().listDatasets()).length).toBe(1); // explicit sample only
    const bundle = [...s.data.values()][0] as {metadata:{datasetId:string}};
    expect(await s.service().getDatasetSnapshot(bundle.metadata.datasetId)).toBeNull();
    s.fail(false);
    const repaired = await s.service().importWorkbook(bytes, {name:'Data.xlsx',scenario:'procurement'});
    expect(repaired.datasetId).toBe(bundle.metadata.datasetId);
    expect((await s.service().listDatasets()).length).toBe(2);
  });
  it('concurrent imports agree on one immutable dataset', async () => {
    const s = setup(); const bytes = await buildExampleWorkbook(true);
    const results = await Promise.all([1,2].map(() => s.service().importWorkbook(bytes,{name:'Data.xlsx',scenario:'procurement'})));
    expect(results[0]).toEqual(results[1]); expect(s.data.size).toBe(2);
  });
  it('rejects incompatible files without saving a dataset and fails closed on outages', async () => {
    const s = setup();
    expect((await s.service().importWorkbook(new Uint8Array([1,2]),{name:'Broken.xlsx',scenario:'procurement'})).status).toBe('rejected');
    expect(s.data.size).toBe(0);
    s.store.paths = async () => { throw new Error('private credentials'); };
    await expect(s.service().listDatasets()).rejects.toBeInstanceOf(StorageUnavailableError);
  });
});
