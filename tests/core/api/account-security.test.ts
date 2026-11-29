import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const ctx = vi.hoisted(() => ({ user: null as null | { id: string }, client: { from: vi.fn(), storage: { from: vi.fn() } } }));
vi.mock('@/server/auth', async importOriginal => {
  const actual = await importOriginal<typeof import('@/server/auth')>();
  return { ...actual, authClient: vi.fn(async () => ctx.client), currentUser: vi.fn(async () => ctx.user), requireUser: vi.fn(async () => {
    if (!ctx.user) throw new actual.AuthenticationRequiredError(); return ctx.user;
  }) };
});
import { AccountDatasetService, uploadInputSchema } from '@/server/datasets/account-service';
import { AuthenticationRequiredError, CloudRequestError } from '@/server/auth';
import { boundedJson } from '@/server/cloud-body';
import { internalFailure } from '@/server/http';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
const userA = '11111111-1111-4111-8111-111111111111';
const datasetId = 'ds_33333333-3333-4333-8333-333333333333';
beforeEach(() => { vi.clearAllMocks(); ctx.user = null; });
afterEach(() => { ctx.user = null; });

describe('account dataset authorization boundary', () => {
  it('anonymous requests see only demo and cannot read a guessed private ID', async () => {
    const service = new AccountDatasetService();
    expect((await service.listDatasets()).map(x => x.datasetId)).toEqual([EXAMPLE_DATASET_ID]);
    expect(await service.getDatasetSnapshot(datasetId)).toBeNull();
    expect(ctx.client.from).not.toHaveBeenCalled();
    await expect(service.history()).rejects.toBeInstanceOf(AuthenticationRequiredError);
  });
  it('every scoped snapshot query pins the authenticated owner and dataset', async () => {
    ctx.user = { id: userA };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: null, error: null })) };
    ctx.client.from.mockReturnValue(query);
    expect(await new AccountDatasetService().getDatasetSnapshot(datasetId)).toBeNull();
    expect(query.eq).toHaveBeenCalledWith('owner_user_id', userA);
    expect(query.eq).toHaveBeenCalledWith('dataset_id', datasetId);
  });
  it('upstream denial fails closed and never opens SQLite', async () => {
    ctx.user = { id: userA };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: null, error: { message: 'private database details' } })) };
    ctx.client.from.mockReturnValue(query);
    await expect(new AccountDatasetService().getDatasetSnapshot(datasetId)).rejects.toBeInstanceOf(CloudRequestError);
  });
  it('history pagination retains full total and authenticated ownership', async () => {
    ctx.user = { id: userA };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn(async () => ({ data: [], count: 123, error: null })) };
    ctx.client.from.mockReturnValue(query);
    expect(await new AccountDatasetService().history(3)).toEqual({ rows: [], total: 123, page: 3, pageSize: 50 });
    expect(query.eq).toHaveBeenCalledWith('owner_user_id', userA);
    expect(query.range).toHaveBeenCalledWith(100, 149);
  });
  it('original-file access requires authentication even for valid UUIDs', async () => {
    await expect(new AccountDatasetService().downloadOriginal('22222222-2222-4222-8222-222222222222')).rejects.toBeInstanceOf(AuthenticationRequiredError);
    expect(ctx.client.storage.from).not.toHaveBeenCalled();
  });
  it('file lookup scopes by session owner before issuing a download capability', async () => {
    ctx.user = { id: userA };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: null, error: null })) };
    ctx.client.from.mockReturnValue(query);
    await expect(new AccountDatasetService().downloadOriginal('22222222-2222-4222-8222-222222222222')).rejects.toMatchObject({ status: 404 });
    expect(query.eq).toHaveBeenCalledWith('owner_user_id', userA);
    expect(ctx.client.storage.from).not.toHaveBeenCalled();
  });
});
it.each([
  { name: '../escape.xlsx', size: 10, scenario: 'procurement' },
  { name: 'macro.xlsm', size: 10, scenario: 'procurement' },
  { name: 'book.xlsx', size: 10485761, scenario: 'procurement' },
  { name: 'book.xlsx', size: 10, scenario: 'procurement', owner_user_id: userA },
])('rejects unsafe file metadata or client-supplied ownership %j', value => {
  expect(uploadInputSchema.safeParse(value).success).toBe(false);
});
it('bounded JSON rejects oversized streaming content and malformed JSON', async () => {
  await expect(boundedJson(new Request('https://app.test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(100) }), 10)).rejects.toMatchObject({ status: 413 });
  await expect(boundedJson(new Request('https://app.test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'bad' }))).rejects.toMatchObject({ status: 400 });
});
it('errors expose neither raw upstream messages nor session details', async () => {
  expect(await internalFailure(new AuthenticationRequiredError()).json()).toEqual({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to access your private workspace.' } });
  expect(JSON.stringify(await internalFailure(new Error('secret session and database')).json())).not.toContain('secret');
});
