import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { executeProductionPipeline } from '../../src/server/datasets/pipeline';
import { defaultDatasetService } from '../../src/server/datasets';
import { generateAuditReportData } from '../../src/server/reports/service';
import { buildAuditReportPdf } from '../../src/server/reports/generator';

describe('Official Procurement Workbook Real PDF Generation', () => {
  it('generates presentation-quality PDF from PS03_2_Procure_to_Pay.xlsx', async () => {
    const workbookPath = path.resolve('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');
    expect(fs.existsSync(workbookPath)).toBe(true);

    const bytes = fs.readFileSync(workbookPath);
    const datasetId = `ds-official-procurement-${Date.now()}`;

    const pipelineResult = await executeProductionPipeline(new Uint8Array(bytes), {
      datasetId,
      name: 'Global Procurement Q4 Audit',
      scenario: 'procurement',
      maxUploadBytes: 15 * 1024 * 1024,
      maxEventRows: 50000,
      maxExpandedBytes: 50 * 1024 * 1024,
      maxArchiveEntries: 100,
    });

    expect(pipelineResult.dataset).not.toBeNull();
    expect(pipelineResult.snapshot).not.toBeNull();
    expect(pipelineResult.report.status).not.toBe('rejected');

    if (!pipelineResult.dataset || !pipelineResult.snapshot) return;

    defaultDatasetService.saveDatasetAtomic(
      pipelineResult.dataset,
      pipelineResult.snapshot,
      pipelineResult.conformance,
      pipelineResult.report,
      'Global Procurement Q4 Audit'
    );

    const reportData = await generateAuditReportData(datasetId, {
      title: 'Global Procurement Process Audit Report',
      subtitle: 'Comprehensive Conformance, Bottleneck, and Risk Investigation',
      classification: 'AUDIT GRADE',
      includeSimulation: true,
      simulationIntervention: {
        activity: 'Payment approval',
        fraction: 0.25,
      },
    });

    expect(reportData).not.toBeNull();
    if (!reportData) return;

    // Verify report data integrity
    expect(reportData.datasetInfo.datasetId).toBe(datasetId);
    expect(reportData.datasetInfo.counts.cases).toBeGreaterThan(50);
    expect(reportData.executiveSummary.totalCases).toBeGreaterThan(50);
    expect(reportData.workflow.flowNodes.length).toBeGreaterThan(0);
    expect(reportData.workflow.topVariants.length).toBeGreaterThan(0);
    expect(reportData.compliance.findings.length).toBeGreaterThan(0);

    const pdfBuffer = buildAuditReportPdf(reportData);
    expect(pdfBuffer).toBeInstanceOf(Buffer);
    expect(pdfBuffer.length).toBeGreaterThan(5000);

    // Save presentation sample report
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'processlens-report-')); 
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, 'ProcessLens_Procurement_Audit_Report.pdf');
    fs.writeFileSync(outPath, pdfBuffer);

    expect(fs.existsSync(outPath)).toBe(true);
    fs.rmSync(outDir, { recursive: true, force: true });
  });
});
