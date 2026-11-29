import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getSamples } from '../../../src/app/api/v1/demo/samples/route';
import { GET as getSampleFile } from '../../../src/app/api/v1/demo/samples/[id]/route';
import { POST as postLoadSample } from '../../../src/app/api/v1/demo/load/route';
import { GET as getDatasetDetail } from '../../../src/app/api/v1/datasets/[id]/route';
import { GET as getDatasetCases } from '../../../src/app/api/v1/datasets/[id]/cases/route';
import { GET as getDatasetAnalytics } from '../../../src/app/api/v1/datasets/[id]/analytics/route';
import { EXAMPLE_DATASET_ID } from '../../../src/lib/example';

function createSameOriginRequest(url: string, method = 'GET', body?: unknown): Request {
  const reqUrl = new URL(url, 'http://localhost');
  return new Request(reqUrl.toString(), {
    method,
    headers: {
      Host: 'localhost',
      Origin: 'http://localhost',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function createCrossOriginRequest(url: string, method = 'POST', body?: unknown): Request {
  const reqUrl = new URL(url, 'http://localhost');
  return new Request(reqUrl.toString(), {
    method,
    headers: {
      Host: 'localhost',
      Origin: 'https://malicious-external-site.com',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe('Route integration: Guided Product Experience & authorized local fixtures', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('denies official file download and import without explicit redistribution permission', async () => {
    vi.stubEnv('PROCESSLENS_OFFICIAL_DEMO_AUTHORIZED', '0');
    for (const id of ['client-delivery', 'procurement', 'it-incident', 'onboarding']) {
      expect((await getSampleFile(createSameOriginRequest(`/api/v1/demo/samples/${id}`), {params: Promise.resolve({id})})).status).toBe(404);
      expect((await postLoadSample(createSameOriginRequest('/api/v1/demo/load', 'POST', {sampleId: id}))).status).toBe(404);
    }
  });

  it.each([null, [], {sampleId: 'sample-procurement', owner: 'forged'}, {sampleId: ''}])('rejects malformed demo payload %j', async payload => {
    const req = new Request('http://localhost/api/v1/demo/load', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(payload)});
    expect((await postLoadSample(req)).status).toBe(400);
  });
  it('limits streamed demo payload bytes', async () => {
    const req = createSameOriginRequest('/api/v1/demo/load', 'POST', {sampleId:'x'.repeat(5000)});
    expect((await postLoadSample(req)).status).toBe(413);
  });

  describe('GET /api/v1/demo/samples', () => {
    it('publishes only the approved synthetic teaching sample', async () => {
      const response = await getSamples();
      expect(response.status).toBe(200);

      const json = await response.json();
      expect(json.data).toBeDefined();
      expect(json.data.map((s: {id: string}) => s.id)).toEqual(['sample-procurement']);
    });
  });

  describe('GET /api/v1/demo/samples/[id]', () => {
    const sampleIds = ['client-delivery', 'procurement', 'it-incident', 'onboarding', 'sample-procurement'];

    for (const sampleId of sampleIds) {
      it(`serves valid downloadable .xlsx bytes for "${sampleId}"`, async () => {
        // Explicit permission is local to this fixture integration test.
        vi.stubEnv('PROCESSLENS_OFFICIAL_DEMO_AUTHORIZED', '1');
        const req = createSameOriginRequest(`/api/v1/demo/samples/${sampleId}`);
        const response = await getSampleFile(req, {
          params: Promise.resolve({ id: sampleId }),
        });

        expect(response.status).toBe(200);
        expect(response.headers.get('Content-Type')).toContain('spreadsheetml.sheet');
        expect(response.headers.get('Content-Disposition')).toContain(`processlens-${sampleId}.xlsx`);

        const buffer = await response.arrayBuffer();
        expect(buffer.byteLength).toBeGreaterThan(1000); // Genuine workbook archive
        expect(response.headers.get('X-Dataset-Provenance')).toContain(sampleId === 'sample-procurement' ? 'fictional teaching' : 'INNOVEDAM 2026 PS03');
      });
    }

    it('returns 404 for non-existent sample ID', async () => {
      const req = createSameOriginRequest('/api/v1/demo/samples/unknown-scenario');
      const response = await getSampleFile(req, {
        params: Promise.resolve({ id: 'unknown-scenario' }),
      });
      expect(response.status).toBe(404);
    });
  });

  describe('POST /api/v1/demo/load: One-Click Production Ingestion & Execution', () => {
    it('rejects cross-origin requests with 403 ORIGIN_MISMATCH', async () => {
      const req = createCrossOriginRequest('/api/v1/demo/load', 'POST', { sampleId: 'client-delivery' });
      const response = await postLoadSample(req);
      expect(response.status).toBe(403);

      const json = await response.json();
      expect(json.error.code).toBe('ORIGIN_MISMATCH');
    });

    it('rejects malformed requests missing sampleId with 400 MALFORMED_REQUEST', async () => {
      const req = createSameOriginRequest('/api/v1/demo/load', 'POST', {});
      const response = await postLoadSample(req);
      expect(response.status).toBe(400);

      const json = await response.json();
      expect(json.error.code).toBe('MALFORMED_REQUEST');
    });

    it('loads the instant built-in sample returning EXAMPLE_DATASET_ID', async () => {
      const req = createSameOriginRequest('/api/v1/demo/load', 'POST', { sampleId: 'sample-procurement' });
      const response = await postLoadSample(req);
      expect(response.status).toBe(201);

      const json = await response.json();
      expect(json.data.datasetId).toBe(EXAMPLE_DATASET_ID);
      expect(json.data.status).toBe('ready');
      expect(json.data.counts.cases).toBe(36);
      expect(json.data.counts.rawEvents).toBe(252);
    });

    it('loads an official authorized workbook ("client-delivery") through real production pipeline', async () => {
      vi.stubEnv('PROCESSLENS_OFFICIAL_DEMO_AUTHORIZED', '1');
      const req = createSameOriginRequest('/api/v1/demo/load', 'POST', { sampleId: 'client-delivery' });
      const response = await postLoadSample(req);
      expect(response.status).toBe(201);

      const json = await response.json();
      expect(json.data.status).toBe('ready');
      expect(json.data.counts.cases).toBe(125);
      expect(json.data.counts.rawEvents).toBe(2006);

      const datasetId = json.data.datasetId;
      expect(datasetId).toBeDefined();

      // Verify the newly created dataset can be queried through the canonical APIs
      const detailReq = createSameOriginRequest(`/api/v1/datasets/${datasetId}`);
      const detailRes = await getDatasetDetail(detailReq, { params: Promise.resolve({ id: datasetId }) });
      expect(detailRes.status).toBe(200);

      const detailJson = await detailRes.json();
      expect(detailJson.data.scenario).toBe('client-delivery');
      expect(detailJson.data.counts.cases).toBe(125);

      // Verify cases endpoint returns reconstructed cases
      const casesReq = createSameOriginRequest(`/api/v1/datasets/${datasetId}/cases?page=1&pageSize=25`);
      const casesRes = await getDatasetCases(casesReq, { params: Promise.resolve({ id: datasetId }) });
      expect(casesRes.status).toBe(200);

      const casesJson = await casesRes.json();
      expect(casesJson.data.rows.length).toBe(25);
      expect(casesJson.data.total).toBe(125);

      // Verify analytics endpoint returns real computed bottlenecks
      const analyticsReq = new NextRequest(`http://localhost/api/v1/datasets/${datasetId}/analytics`);
      const analyticsRes = await getDatasetAnalytics(analyticsReq, { params: Promise.resolve({ id: datasetId }) });
      expect(analyticsRes.status).toBe(200);

      const analyticsJson = await analyticsRes.json();
      expect(analyticsJson.data.totalCases).toBe(125);
      expect(Object.keys(analyticsJson.data.activities).length).toBeGreaterThan(0);
      expect(analyticsJson.data.elapsed.finalElapsed.median).toBeGreaterThan(0);
    });

    it('loads the prioritized Procure-to-Pay sample and enables downstream intelligence routes', async () => {
      vi.stubEnv('PROCESSLENS_OFFICIAL_DEMO_AUTHORIZED', '1');
      const req = createSameOriginRequest('/api/v1/demo/load', 'POST', { sampleId: 'procurement' });
      const response = await postLoadSample(req);
      expect(response.status).toBe(201);

      const json = await response.json();
      expect(json.data.status).toBe('ready');
      expect(json.data.counts.cases).toBe(125);
      expect(json.data.counts.rawEvents).toBe(2022);

      const datasetId = json.data.datasetId;
      expect(datasetId).toBeDefined();

      // Query detail
      const detailReq = createSameOriginRequest(`/api/v1/datasets/${datasetId}`);
      const detailRes = await getDatasetDetail(detailReq, { params: Promise.resolve({ id: datasetId }) });
      expect(detailRes.status).toBe(200);

      const detailJson = await detailRes.json();
      expect(detailJson.data.scenario).toBe('procurement');
      expect(detailJson.data.counts.cases).toBe(125);
    });
  });
});
