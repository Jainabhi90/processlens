import { createHash, randomUUID } from 'node:crypto';
import type { DatasetMetadata, DatasetSnapshot, DeepReadonly, ImportResult, Scenario } from '@/contracts';
import { ENGINE_VERSION, SCHEMA_VERSION, scenarioSchema } from '@/contracts';
import { serverConfig } from '../config';
import { workspaceOwnerHash } from '../workspace-session';
import { getExampleDataset } from '../examples/dataset';
import { EXAMPLE_DATASET_ID } from '../examples/workbook';
import { DatasetService, OversizedUploadError } from './local-service';
import { executeProductionPipeline } from './pipeline';

export class StorageUnavailableError extends Error {
  constructor() { super('Your workspace could not be reached. Please try again in a moment.'); }
}

type StoredRow = { metadata: DatasetMetadata; bundle: DatasetSnapshot };
export interface RemoteStoreConfig { url: string; key: string }

/** One immutable row holds input, analysis, conformance and import health atomically. */
export class RemoteDatasetService extends DatasetService {
  constructor(
    private config: () => RemoteStoreConfig,
    private owner: (create?: boolean) => Promise<string | null> = workspaceOwnerHash,
    private request: typeof fetch = fetch,
  ) { super(() => { throw new Error('Remote storage cannot use a local database.'); }); }

  private async rest<T>(table: string, params: Record<string, string>, init: RequestInit = {}): Promise<T> {
    const { url, key } = this.config();
    const target = new URL(`/rest/v1/${table}`, url);
    Object.entries(params).forEach(([name, value]) => target.searchParams.set(name, value));
    let response: Response;
    try {
      response = await this.request(target, {
        ...init, cache: 'no-store', signal: AbortSignal.timeout(15000),
        headers: { apikey: key, 'Content-Type': 'application/json', ...init.headers },
      });
    } catch { throw new StorageUnavailableError(); }
    if (!response.ok) throw new StorageUnavailableError();
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  override async listDatasets(): Promise<DatasetMetadata[]> {
    const owner = await this.owner();
    const rows = owner ? await this.rest<{ metadata: DatasetMetadata }[]>('processlens_datasets', {
      select: 'metadata', owner_hash: `eq.${owner}`, order: 'created_at.desc', limit: '100',
    }) : [];
    return [...rows.map(row => row.metadata), (await getExampleDataset()).metadata];
  }

  override async getDatasetSnapshot(id: string, engineVersion = ENGINE_VERSION): Promise<DeepReadonly<DatasetSnapshot> | null> {
    if (id === EXAMPLE_DATASET_ID) return engineVersion === ENGINE_VERSION ? getExampleDataset() : null;
    const owner = await this.owner();
    if (!owner || !/^ds_[a-f0-9-]{36}$/.test(id)) return null;
    const rows = await this.rest<StoredRow[]>('processlens_datasets', {
      select: 'metadata,bundle', owner_hash: `eq.${owner}`, dataset_id: `eq.${id}`, engine_version: `eq.${engineVersion}`, limit: '1',
    });
    return rows[0] ? structuredClone(rows[0].bundle) : null;
  }

  override async importWorkbook(bytes: Uint8Array, options: { name: string; scenario: Scenario }): Promise<ImportResult> {
    const config = serverConfig();
    if (bytes.byteLength > config.maxUploadBytes) throw new OversizedUploadError('Upload exceeds the configured size limit.');
    const scenario = scenarioSchema.parse(options.scenario);
    const owner = await this.owner(true);
    if (!owner) throw new StorageUnavailableError();
    const inputHash = createHash('sha256').update(bytes).digest('hex');
    const match = { owner_hash: `eq.${owner}`, input_hash: `eq.${inputHash}`, scenario: `eq.${scenario}`, schema_version: `eq.${SCHEMA_VERSION}`, engine_version: `eq.${ENGINE_VERSION}` };
    const existing = await this.rest<{ metadata: DatasetMetadata }[]>('processlens_datasets', { ...match, select: 'metadata', limit: '1' });
    if (existing[0]) return existing[0].metadata.health;
    const result = await executeProductionPipeline(bytes, { ...config, ...options, scenario, datasetId: `ds_${randomUUID()}` });
    if (!result.dataset || !result.snapshot || result.report.status === 'rejected') {
      await this.rest('processlens_imports', {}, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ owner_hash: owner, report: result.report }) });
      return result.report;
    }
    const dataset = result.dataset;
    const metadata: DatasetMetadata = {
      datasetId: dataset.datasetId, name: options.name, inputHash, scenario,
      importedAtMs: Date.now(), schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION,
      status: result.report.status, health: result.report,
      counts: { cases: dataset.cases.length, events: dataset.events.length,
        completed: dataset.cases.filter(c => c.status === 'Completed').length,
        inProgress: dataset.cases.filter(c => c.status === 'In progress').length,
        unknown: dataset.cases.filter(c => c.status === 'Unknown').length },
    };
    const bundle: DatasetSnapshot = { metadata, dataset, snapshot: result.snapshot, conformance: result.conformance };
    await this.rest('processlens_datasets', { on_conflict: 'owner_hash,input_hash,scenario,schema_version,engine_version' }, {
      method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ owner_hash: owner, dataset_id: metadata.datasetId, input_hash: inputHash, scenario, schema_version: SCHEMA_VERSION, engine_version: ENGINE_VERSION, metadata, bundle }),
    });
    // A concurrent identical import can win the unique constraint. Return its actual ID.
    const persisted = await this.rest<{ metadata: DatasetMetadata }[]>('processlens_datasets', { ...match, select: 'metadata', limit: '1' });
    if (!persisted[0]) throw new StorageUnavailableError();
    return persisted[0].metadata.health;
  }

  override saveDatasetAtomic(): DatasetMetadata {
    throw new Error('Use importWorkbook for durable storage. Direct snapshot writes are local-only.');
  }
}
