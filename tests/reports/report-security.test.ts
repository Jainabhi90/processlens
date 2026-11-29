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
