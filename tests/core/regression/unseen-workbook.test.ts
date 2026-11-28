import { expect, it } from 'vitest';
import { unseenWorkbook } from '../../helpers/unseen-workbook';
import { createDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { buildBenchmarkExport, escapeCsvField, serializeBenchmarkCsv } from '../../../src/core/benchmark';
it('imports an actual unseen XLSX, reconstructs and persists independent expected results, then exports the same cohort', async () => {
  const db = createDatabase(':memory:');
  try {
    const service = new DatasetService(() => db);
    const report = await service.importWorkbook(await unseenWorkbook(), { name: 'Archive intake', scenario: 'it-incident' });
    expect(report.status).toBe('ready');
    expect(report.counts).toEqual({ cases: 4, rawEvents: 17, accepted: 17, ignored: 0, quarantined: 0 });
    const data = (await service.getDatasetSnapshot(report.datasetId!))!;
    const output = buildBenchmarkExport(data, {});
    const standard = output.rows.find(c => c.case_id === '-123')!;
    expect(standard.elapsed_min).toBe(90);
    expect(standard.longest_wait_min).toBe(30);
    expect(standard.longest_wait_activity).toBe('Seal archive');
    expect(standard.deviation_flags).toContain('STANDARD_PATH');
    expect(output.rows.find(c => c.case_id === 'ARCH-GAP')?.deviation_flags).toContain('MISSING_MANDATORY');
    expect(output.rows.find(c => c.case_id === 'ARCH-ALT')?.deviation_flags).toContain('APPROVED_ALTERNATIVE');
    // Frozen policy requires a valid completion for observed elapsed.
    expect(output.rows.find(c => c.case_id === 'ARCH-OPEN')?.elapsed_kind).toBe('unknown');
    expect(output.rows.find(c => c.case_id === 'ARCH-OPEN')?.elapsed_min).toBeNull();
    expect(output.rows.find(c => c.case_id === 'ARCH-OPEN')?.deviation_flags).not.toContain('MISSING_MANDATORY');
    const page = (await service.listCases(report.datasetId!, { site: 'Oslo', page: 1, pageSize: 100 }))!;
    expect(buildBenchmarkExport(data, { site: 'Oslo' }).rows.map(c => c.case_id)).toEqual(page.rows.map(c => c.caseId));
    expect(serializeBenchmarkCsv(output)).toContain("'-123");
    expect(escapeCsvField(-123)).toBe('-123');
    const detail = (await service.getCase(report.datasetId!, '-123'))!;
    expect(detail.events).toHaveLength(6);
    expect(detail.events.every(e => e.caseId === '-123')).toBe(true);
  } finally { db.close(); }
});
