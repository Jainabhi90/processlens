import { describe, expect, it } from 'vitest';
import type { NextRequest } from 'next/server';
import { GET, POST } from '../../src/app/api/v1/datasets/[id]/report/route';
const context = {params: Promise.resolve({id: 'sample-procurement-v1'})};
const request = (query = '', body?: unknown, origin?: string) => new Request(`http://localhost/api/v1/datasets/sample-procurement-v1/report${query}`, {
  method: body === undefined ? 'GET' : 'POST', headers: {'content-type':'application/json', ...(origin ? {origin} : {})},
  ...(body === undefined ? {} : {body: JSON.stringify(body)}),
}) as NextRequest;
describe('Report trust boundary', () => {
  it.each(['?format=html', '?classification=PUBLIC', '?sections=cover,script', '?format=pdf&format=json', '?owner=another', '?includeSimulation=maybe'])('rejects invalid query %s before reading data', async query => {
    expect((await GET(request(query), context)).status).toBe(400);
  });
  it.each([null, [], {sections:{script:true}}, {classification:'PUBLIC'}, {simulationIntervention:{activity:'A',fraction:2}}, {filter:{owner:'another'}}, {title:'x'.repeat(301)}])('rejects invalid config %j', async body => {
    expect((await POST(request('',body),context)).status).toBe(400);
  });
  it('rejects oversized request and cross-site request', async () => {
    expect((await POST(request('',{title:'x'.repeat(17000)}),context)).status).toBe(413);
    expect((await POST(request('',{},'https://external.example'),context)).status).toBe(403);
  });
});

it('reports completed variant duration from canonical cases even when discovery omits optional timing', async () => {
  const { EXAMPLE_DATASET_ID } = await import('../../src/lib/example');
  const { createDatabase, setDatabase } = await import('../../src/server/database');
  const { defaultDatasetService } = await import('../../src/server/datasets');
  const { getExampleDataset } = await import('../../src/server/examples/dataset');
  const db = createDatabase(':memory:');
  setDatabase(db);
  try {
  const sample = await getExampleDataset();
  await defaultDatasetService.saveDatasetAtomic(sample.dataset,sample.snapshot,sample.conformance,sample.metadata.health,sample.metadata.name);
  const req = new Request(`http://localhost/api/v1/datasets/${EXAMPLE_DATASET_ID}/report`) as NextRequest;
  const response = await GET(req,{params:Promise.resolve({id:EXAMPLE_DATASET_ID})});
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.workflow.topVariants[0].medianElapsedMin).toBe(145);
  expect(body.data.workflow.topVariants[1].medianElapsedMin).toBeNull();
  } finally { setDatabase(undefined); db.close(); }
});
