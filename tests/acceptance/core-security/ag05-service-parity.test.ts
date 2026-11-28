// Reconciles AG-05 2098874's old Q4 suite to canonical Q3.2 and AG-01's scope.
// These are real SQLite/service + in-process handler checks, not HTTP/browser E2E.
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { CohortFilter } from '../../../src/contracts';
import { createDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { buildBenchmarkExport } from '../../../src/core/benchmark';
import { handleDatasetExport } from '../../../src/server/export';
it('Q3.2 service/handler parity across every filter and full paginated cohort', async () => {
  const db = createDatabase(':memory:');
  try {
    const service = new DatasetService(() => db);
    const report = await service.importWorkbook(readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx'), {scenario:'procurement',name:'Parity fixture'});
    const id = report.datasetId!;
    const data = (await service.getDatasetSnapshot(id))!;
    const result = data.snapshot.cases[0];
    const input = data.dataset.cases.find(c => c.caseId === result.caseId)!;
    const filters: CohortFilter[] = [{}, {status:'Completed'}, {status:'In progress'}, {priority:input.priority}, {complexity:input.complexity}, {site:input.site}, {channel:input.channel}, {variant:JSON.stringify(result.path)}, {q:result.caseId.toLowerCase()}, {site:input.site,priority:input.priority}, {q:'definitely-no-such-case'}];
    for (const filter of filters) {
      // Independent contract oracle, without calling the shared predicate under test.
      const expected = data.snapshot.cases.filter(c => {
        const ci = data.dataset.cases.find(i => i.caseId === c.caseId)!;
        return (filter.status === undefined || c.status === filter.status)
          && (filter.priority === undefined || ci.priority === filter.priority)
          && (filter.complexity === undefined || ci.complexity === filter.complexity)
          && (filter.site === undefined || ci.site === filter.site)
          && (filter.channel === undefined || ci.channel === filter.channel)
          && (filter.variant === undefined || JSON.stringify(c.path) === filter.variant)
          && (filter.q === undefined || c.caseId.toLowerCase().includes(filter.q.toLowerCase()));
      }).map(c => c.caseId).sort();
      const listed: string[] = [];
      // Valid canonical pageSize=25; do not bypass the API's <=100 limit with 200.
      for (let page=1;page<=Math.max(1,Math.ceil(expected.length/25));page++) {
        const batch = (await service.listCases(id,{...filter,page,pageSize:25}))!;
        expect(batch.total).toBe(expected.length);
        listed.push(...batch.rows.map(c=>c.caseId));
      }
      expect(listed).toEqual(expected);
      expect(buildBenchmarkExport(data,filter).rows.map(r=>r.case_id)).toEqual(expected);
      for (const format of ['json','csv']) {
        const url = new URL(`http://localhost/api/v1/datasets/${id}/export`);
        url.searchParams.set('format',format);
        for (const [key,value] of Object.entries(filter)) url.searchParams.set(key,value);
        const response = await handleDatasetExport(id,url,service);
        expect(response.status).toBe(200);
        if (format==='json') expect((await response.json()).data.rows.map((r:{case_id:string})=>r.case_id)).toEqual(expected);
        else {
          // This official fixture has simple case IDs; this is not a general CSV parser.
          expect(expected.every(caseId=>!/[",\r\n]/.test(caseId))).toBe(true);
          const ids=(await response.text()).trimEnd().split('\r\n').slice(1).map(line=>line.split(',')[1]);
          expect(ids).toEqual(expected);
        }
      }
    }
  } finally { db.close(); }
});
