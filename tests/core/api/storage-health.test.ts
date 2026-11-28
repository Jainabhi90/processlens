import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../../src/app/api/v1/health/route';

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe('Safe hosted storage diagnostics', () => {
  it('reports missing configuration in server logs without making a remote call', async () => {
    vi.stubEnv('VERCEL', '1'); vi.stubEnv('SUPABASE_URL', 'https://storage.test'); vi.stubEnv('SUPABASE_SECRET_KEY', '');
    const request = vi.spyOn(globalThis, 'fetch');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await GET();
    expect(response.status).toBe(503);
    expect(log).toHaveBeenCalledWith('ProcessLens storage health failed', { stage: 'configuration', missing: ['SUPABASE_SECRET_KEY'] });
    expect(request).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain('SUPABASE_SECRET_KEY');
  });
  it('distinguishes rejected credentials without disclosing the key or upstream body', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://storage.test'); vi.stubEnv('SUPABASE_SECRET_KEY', 'sensitive-test-value');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('private-upstream-details', { status: 401 }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await GET()).status).toBe(503);
    expect(log).toHaveBeenCalledWith('ProcessLens storage health failed', { stage: 'upstream-response', upstreamStatus: 401 });
    expect(JSON.stringify(log.mock.calls)).not.toContain('sensitive-test-value');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-upstream-details');
  });
  it('reports durable storage only after the live store responds successfully', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://storage.test'); vi.stubEnv('SUPABASE_SECRET_KEY', 'sensitive-test-value');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([]));
    const response = await GET();
    expect(response.status).toBe(200);
    expect((await response.json()).data.storage).toBe('durable');
  });
});
