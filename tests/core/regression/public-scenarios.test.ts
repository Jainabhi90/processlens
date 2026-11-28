import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { buildBenchmarkExport } from '../../../src/core/benchmark';
import type { Scenario } from '../../../src/contracts';
const references: [Scenario, string, number, number, number, number, number, number, number][] = [
  ['client-delivery', 'PS03_1_Client_Delivery.xlsx', 2006, 1003, 119, 9, 16, 11, 1127],
  ['procurement', 'PS03_2_Procure_to_Pay.xlsx', 2022, 1011, 119, 9, 13, 13, 1073],
  ['it-incident', 'PS03_3_IT_Incident.xlsx', 1978, 989, 121, 8, 22, 16, 1060],
  ['onboarding', 'PS03_4_Employee_Onboarding.xlsx', 1990, 995, 119, 9, 16, 13, 1191],
];
describe('Official workbooks through production ingestion, analysis, SQLite and export', () => {
  for (const [scenario, filename, events, pairs, completed, paths, gaps, alternatives, median] of references) it(scenario, async () => {
    const db = createDatabase(':memory:');
    try {
      const service = new DatasetService(() => db);
      const report = await service.importWorkbook(readFileSync(`tests/fixtures/public/${filename}`), { scenario, name: filename });
      expect(report.status).toBe('ready');
      expect(report.counts).toEqual({ rawEvents: events, accepted: events, ignored: 0, quarantined: 0, cases: 125 });
      const data = (await service.getDatasetSnapshot(report.datasetId!))!;
      const cases = data.snapshot.cases;
      expect(cases.reduce((n, c) => n + c.activities.filter(a => a.startMs !== null && a.endMs !== null).length, 0)).toBe(pairs);
      expect(cases.filter(c => c.status === 'Completed')).toHaveLength(completed);
      expect(new Set(cases.map(c => JSON.stringify(c.path))).size).toBe(paths);
      expect(cases.filter(c => c.flags.includes('MISSING_MANDATORY'))).toHaveLength(gaps);
      expect(cases.filter(c => c.flags.includes('APPROVED_ALTERNATIVE'))).toHaveLength(alternatives);
      const elapsed = cases.filter(c => c.status === 'Completed').map(c => c.elapsedMin!).sort((a, b) => a - b);
      expect(elapsed[Math.floor(elapsed.length / 2)]).toBe(median);
      const exported = buildBenchmarkExport(data, {});
      expect(exported.rows).toHaveLength(125);
      const listed = (await service.listCases(report.datasetId!, { status: 'Completed', page: 1, pageSize: 100 }))!;
      const cohort = buildBenchmarkExport(data, { status: 'Completed' });
      expect(cohort.rows.slice(0, 100).map(r => r.case_id)).toEqual(listed.rows.map(c => c.caseId));
      expect(cohort.rows).toHaveLength(listed.total);
      if (scenario === 'procurement') {
        const waits = cases.flatMap(c => c.activities).filter(a => a.name === 'Payment approval').map(a => a.waitMin!);
        expect(waits).toHaveLength(137);
        expect(waits.reduce((a, b) => a + b, 0) / waits.length).toBe(177.4160583941606);
      }
    } finally { db.close(); }
  });
});
