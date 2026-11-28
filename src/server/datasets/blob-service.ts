import { createHash } from 'node:crypto';
import { get, list, put } from '@vercel/blob';
import type { DatasetMetadata, DatasetSnapshot, DeepReadonly, ImportResult, Scenario } from '@/contracts';
import { ENGINE_VERSION, SCHEMA_VERSION, scenarioSchema } from '@/contracts';
import { serverConfig } from '../config';
import { workspaceOwnerHash } from '../workspace-session';
import { getExampleDataset } from '../examples/dataset';
import { EXAMPLE_DATASET_ID } from '../examples/workbook';
import { DatasetService, OversizedUploadError } from './local-service';
import { StorageUnavailableError } from './remote-service';
import { executeProductionPipeline } from './pipeline';

export interface PrivateDocumentStore {
  read<T>(path: string): Promise<T | null>;
  write(path: string, value: unknown): Promise<void>;
  paths(prefix: string): Promise<string[]>;
}

export const privateDocuments: PrivateDocumentStore = {
  async read<T>(path: string): Promise<T | null> {
    const result = await get(path, { access: 'private', useCache: false });
    if (!result) return null;
    if (result.statusCode !== 200 || !result.stream) throw new StorageUnavailableError();
    return new Response(result.stream).json() as Promise<T>;
  },
  async write(path, value) {
    await put(path, JSON.stringify(value), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: false });
  },
  async paths(prefix) {
    const paths: string[] = [];
    let cursor: string | undefined;
    do {
      const result = await list({ prefix, cursor, limit: 1000 });
      paths.push(...result.blobs.map(blob => blob.pathname));
      cursor = result.hasMore ? result.cursor : undefined;
    } while (cursor);
    return paths;
  },
};

/** Immutable bundles are saved before their small discoverable metadata record. */
export class BlobDatasetService extends DatasetService {
  constructor(private store: PrivateDocumentStore = privateDocuments,
    private owner: (create?: boolean) => Promise<string | null> = workspaceOwnerHash) {
    super(() => { throw new Error('Private Blob storage cannot use SQLite.'); });
  }
  private prefix(owner: string) { return `workspaces/${owner}/`; }
  private async read<T>(path: string) {
    try { return await this.store.read<T>(path); } catch { throw new StorageUnavailableError(); }
  }
  private async ensure<T>(path: string, value: T): Promise<T> {
    try { await this.store.write(path, value); return value; }
    catch {
      // A concurrent request may have committed the same immutable document.
      const existing = await this.read<T>(path);
      if (existing) return existing;
      throw new StorageUnavailableError();
    }
  }
  override async listDatasets(): Promise<DatasetMetadata[]> {
    const owner = await this.owner();
    let metadata: DatasetMetadata[] = [];
    if (owner) {
      let paths: string[];
      try { paths = await this.store.paths(`${this.prefix(owner)}metadata/`); } catch { throw new StorageUnavailableError(); }
      const records = await Promise.all(paths.map(path => this.read<DatasetMetadata>(path)));
      metadata = records.filter((record): record is DatasetMetadata => record !== null).sort((a, b) => b.importedAtMs - a.importedAtMs);
    }
    return [...metadata, (await getExampleDataset()).metadata];
  }
  override async getDatasetSnapshot(id: string, engineVersion = ENGINE_VERSION): Promise<DeepReadonly<DatasetSnapshot> | null> {
    if (id === EXAMPLE_DATASET_ID) return engineVersion === ENGINE_VERSION ? getExampleDataset() : null;
    const owner = await this.owner();
    if (!owner || !/^ds_[a-f0-9-]{36}$/.test(id)) return null;
    const metadata = await this.read<DatasetMetadata>(`${this.prefix(owner)}metadata/${id}.json`);
    if (!metadata || metadata.engineVersion !== engineVersion) return null;
    const bundle = await this.read<DatasetSnapshot>(`${this.prefix(owner)}datasets/${id}.json`);
    if (!bundle) throw new StorageUnavailableError();
    return bundle;
  }
  override async importWorkbook(bytes: Uint8Array, options: { name: string; scenario: Scenario }): Promise<ImportResult> {
    const config = serverConfig();
    if (bytes.byteLength > config.maxUploadBytes) throw new OversizedUploadError('Upload exceeds the configured size limit.');
    const scenario = scenarioSchema.parse(options.scenario);
    const owner = await this.owner(true);
    if (!owner) throw new StorageUnavailableError();
    const inputHash = createHash('sha256').update(bytes).digest('hex');
    const identity = createHash('sha256').update(JSON.stringify([owner, inputHash, scenario, SCHEMA_VERSION, ENGINE_VERSION])).digest('hex').slice(0, 32);
    const id = `ds_${identity.slice(0, 8)}-${identity.slice(8, 12)}-${identity.slice(12, 16)}-${identity.slice(16, 20)}-${identity.slice(20)}`;
    const bundlePath = `${this.prefix(owner)}datasets/${id}.json`;
    let bundle = await this.read<DatasetSnapshot>(bundlePath);
    if (!bundle) {
      const result = await executeProductionPipeline(bytes, { ...config, ...options, scenario, datasetId: id });
      if (!result.dataset || !result.snapshot || result.report.status === 'rejected') return result.report;
      const dataset = result.dataset;
      const metadata: DatasetMetadata = {
        datasetId: id, name: options.name, inputHash, scenario, importedAtMs: Date.now(),
        schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION, status: result.report.status, health: result.report,
        counts: { cases: dataset.cases.length, events: dataset.events.length,
          completed: dataset.cases.filter(c => c.status === 'Completed').length,
          inProgress: dataset.cases.filter(c => c.status === 'In progress').length,
          unknown: dataset.cases.filter(c => c.status === 'Unknown').length },
      };
      bundle = await this.ensure(bundlePath, { metadata, dataset, snapshot: result.snapshot, conformance: result.conformance });
    }
    await this.ensure(`${this.prefix(owner)}metadata/${id}.json`, bundle.metadata);
    return bundle.metadata.health;
  }
  override saveDatasetAtomic(): DatasetMetadata { throw new Error('Use importWorkbook for durable storage.'); }
}
