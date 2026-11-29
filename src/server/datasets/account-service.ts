import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ENGINE_VERSION, SCHEMA_VERSION, scenarioSchema, type DatasetMetadata, type DatasetSnapshot, type ImportResult, type Scenario } from '@/contracts';
import { authClient, requireUser, currentUser, CloudRequestError } from '../auth';
import { serverConfig } from '../config';
import { DatasetService, OversizedUploadError } from './local-service';
import { executeProductionPipeline } from './pipeline';
import { getExampleDataset } from '../examples/dataset';
import { EXAMPLE_DATASET_ID } from '../examples/workbook';

export const WORKBOOK_BUCKET = 'processlens-workbooks';
export const uploadInputSchema = z.object({
  name: z.string().min(1).max(200).regex(/^[^/\\\x00-\x1f]+\.xlsx$/i),
  size: z.number().int().min(1).max(10 * 1024 * 1024), scenario: scenarioSchema,
}).strict();
type Upload = { id: string; owner_user_id: string; name: string; size_bytes: number; scenario: Scenario; path: string; state: string; dataset_id: string | null };
function checked(error: { message?: string; code?: string } | null) {
  if (error) throw new CloudRequestError(error.message?.includes('rate limit') ? 429 : 503, error.message?.includes('rate limit') ? 'RATE_LIMITED' : 'CLOUD_UNAVAILABLE');
}

/** Same pipeline as SQLite. Postgres stores one atomic, immutable analysis bundle. */
export class AccountDatasetService extends DatasetService {
  constructor() { super(() => { throw new Error('Account storage cannot fall back to SQLite.'); }); }
  override async listDatasets(): Promise<DatasetMetadata[]> {
    const user = await currentUser(); const result: DatasetMetadata[] = [];
    if (user) {
      const client = await authClient();
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await client.from('processlens_datasets').select('metadata').eq('owner_user_id', user.id).order('created_at', { ascending: false }).order('dataset_id').range(offset, offset + 99);
        checked(error); result.push(...(data ?? []).map(x => x.metadata as DatasetMetadata));
        if (!data || data.length < 100) break;
      }
    }
    return [...result, (await getExampleDataset()).metadata];
  }
  override async getDatasetSnapshot(id: string, version = ENGINE_VERSION) {
    if (id === EXAMPLE_DATASET_ID) return version === ENGINE_VERSION ? getExampleDataset() : null;
    const user = await currentUser();
    if (!user || !/^ds_[a-f0-9-]{36}$/.test(id)) return null;
    const client = await authClient();
    const { data, error } = await client.from('processlens_datasets').select('bundle').eq('owner_user_id', user.id).eq('dataset_id', id).eq('engine_version', version).maybeSingle();
    checked(error); return data ? structuredClone(data.bundle as DatasetSnapshot) : null;
  }
  async beginUpload(input: z.infer<typeof uploadInputSchema>) {
    const value = uploadInputSchema.parse(input); const user = await requireUser(); const client = await authClient();
    const id = randomUUID(); const path = `${user.id}/${id}.xlsx`;
    const { error } = await client.from('processlens_uploads').insert({ id, owner_user_id: user.id, name: value.name, scenario: value.scenario, size_bytes: value.size, path }); checked(error);
    const signed = await client.storage.from(WORKBOOK_BUCKET).createSignedUploadUrl(path);
    if (signed.error) {
      await client.from('processlens_uploads').update({ state: 'rejected' }).eq('id', id).eq('owner_user_id', user.id);
      checked(signed.error);
    }
    return { uploadId: id, signedUrl: signed.data!.signedUrl };
  }
  private async upload(id: string): Promise<Upload> {
    if (!z.uuid().safeParse(id).success) throw new CloudRequestError(404, 'NOT_FOUND');
    const user = await requireUser(); const client = await authClient();
    const { data, error } = await client.from('processlens_uploads').select('*').eq('id', id).eq('owner_user_id', user.id).maybeSingle(); checked(error);
    if (!data) throw new CloudRequestError(404, 'NOT_FOUND');
    return data as Upload;
  }
  async completeUpload(id: string): Promise<ImportResult> {
    const u = await this.upload(id); const client = await authClient();
    if (u.state === 'committed' && u.dataset_id) {
      const bundle = await this.getDatasetSnapshot(u.dataset_id); if (bundle) return bundle.metadata.health;
    }
    if (u.state !== 'issued') throw new CloudRequestError(409, 'UPLOAD_NOT_PENDING');
    const { data: file, error } = await client.storage.from(WORKBOOK_BUCKET).download(u.path); checked(error);
    if (!file) throw new CloudRequestError(404, 'NOT_FOUND');
    if (file.size !== u.size_bytes || file.size > 10 * 1024 * 1024) { await this.reject(u); throw new CloudRequestError(400, 'FILE_SIZE_MISMATCH'); }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const idDataset = `ds_${randomUUID()}`;
    const result = await executeProductionPipeline(bytes, { ...serverConfig(), maxUploadBytes: 10 * 1024 * 1024, datasetId: idDataset, name: u.name, scenario: u.scenario });
    if (!result.dataset || !result.snapshot || result.report.status === 'rejected') {
      const { error: logError } = await client.from('processlens_imports').insert({ owner_hash: createHash('sha256').update(u.owner_user_id).digest('hex'), owner_user_id: u.owner_user_id, upload_id: u.id, report: result.report }); checked(logError);
      await this.reject(u); return result.report;
    }
    const dataset = result.dataset;
    const metadata: DatasetMetadata = {
      datasetId: idDataset, name: u.name, inputHash: createHash('sha256').update(bytes).digest('hex'),
      scenario: u.scenario, importedAtMs: Date.now(), schemaVersion: SCHEMA_VERSION, engineVersion: ENGINE_VERSION,
      status: result.report.status, health: result.report,
      counts: { cases: dataset.cases.length, events: dataset.events.length,
        completed: dataset.cases.filter(c => c.status === 'Completed').length,
        inProgress: dataset.cases.filter(c => c.status === 'In progress').length,
        unknown: dataset.cases.filter(c => c.status === 'Unknown').length },
    };
    const bundle: DatasetSnapshot = { metadata, dataset, snapshot: result.snapshot, conformance: result.conformance };
    const saved = await client.rpc('processlens_commit_import', { p_upload: u.id, p_bundle: bundle }); checked(saved.error);
    return saved.data as ImportResult;
  }
  private async reject(u: Upload) {
    const client = await authClient();
    const removed = await client.storage.from(WORKBOOK_BUCKET).remove([u.path]); checked(removed.error);
    const update = await client.from('processlens_uploads').update({ state: 'rejected' }).eq('id', u.id).eq('owner_user_id', u.owner_user_id); checked(update.error);
  }
  override async importWorkbook(bytes: Uint8Array, options: { name: string; scenario: Scenario }) {
    if (bytes.byteLength > serverConfig().maxUploadBytes) throw new OversizedUploadError('Use direct upload for files above the request limit.');
    const ticket = await this.beginUpload({ ...options, size: bytes.byteLength });
    const u = await this.upload(ticket.uploadId); const client = await authClient();
    const uploaded = await client.storage.from(WORKBOOK_BUCKET).upload(u.path, bytes, { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', upsert: false });
    if (uploaded.error) { await this.reject(u); checked(uploaded.error); }
    return this.completeUpload(ticket.uploadId);
  }
  async history(page = 1) {
    const user = await requireUser(); const client = await authClient();
    const { data, error, count } = await client.from('processlens_uploads').select('id,name,scenario,size_bytes,state,dataset_id,created_at', { count: 'exact' }).eq('owner_user_id', user.id).order('created_at', { ascending: false }).order('id').range((page - 1) * 50, page * 50 - 1); checked(error); return { rows: data, total: count, page, pageSize: 50 };
  }
  async downloadOriginal(id: string) {
    const u = await this.upload(id); if (u.state !== 'committed') throw new CloudRequestError(404, 'NOT_FOUND');
    const client = await authClient(); const result = await client.storage.from(WORKBOOK_BUCKET).createSignedUrl(u.path, 30); checked(result.error); return result.data!.signedUrl;
  }
  async removeUpload(id: string) {
    const u = await this.upload(id); const client = await authClient();
    const mark = await client.from('processlens_uploads').update({ state: 'deleting' }).eq('id', id).eq('owner_user_id', u.owner_user_id); checked(mark.error);
    const result = await client.storage.from(WORKBOOK_BUCKET).remove([u.path]); checked(result.error);
    const done = await client.from('processlens_uploads').update({ state: 'deleted' }).eq('id', id).eq('owner_user_id', u.owner_user_id); checked(done.error);
  }
  override saveDatasetAtomic(): DatasetMetadata { throw new Error('Use an authenticated import transaction.'); }
}
export const accountDatasetService = new AccountDatasetService();
