import { describe, it, expect } from 'vitest';
import {
  PdfDocument,
  drawPageFooter,
  drawTable,
  drawHorizontalBarChart,
  drawProcessFlowchart,
  COLORS,
} from '../../src/server/reports/pdf';

describe('PDF Builder & Vector Layout Engine', () => {
  it('generates a valid conforming PDF-1.4 binary buffer', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    page.drawText('ProcessLens Test Document', 50, 50, {
      font: 'Helvetica-Bold',
      size: 16,
      color: COLORS.primary,
    });

    page.drawLine(50, 70, 500, 70, { stroke: COLORS.slate400, lineWidth: 1 });

    const buffer = doc.toBuffer();
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(100);

    const pdfString = buffer.toString('utf-8');
    // PDF Header
    expect(pdfString.startsWith('%PDF-1.4')).toBe(true);
    // PDF Objects
    expect(pdfString).toContain('/Type /Catalog');
    expect(pdfString).toContain('/Type /Pages');
    expect(pdfString).toContain('/Type /Font');
    expect(pdfString).toContain('/BaseFont /Helvetica');
    // XRef & Trailer
    expect(pdfString).toContain('xref\n');
    expect(pdfString).toContain('trailer\n');
    expect(pdfString).toContain('startxref\n');
    expect(pdfString.trim().endsWith('%%EOF')).toBe(true);
  });

  it('supports multi-page document creation and page count replacement', () => {
    const doc = new PdfDocument();

    // Page 1
    const p1 = doc.currentPage;
    p1.drawText('Page One Header', 40, 50, { font: 'Helvetica-Bold', size: 14 });
    drawPageFooter(p1, 1, '29-Nov-2026, 1:00 PM IST');

    // Page 2
    const p2 = doc.addPage();
    p2.drawText('Page Two Header', 40, 50, { font: 'Helvetica-Bold', size: 14 });
    drawPageFooter(p2, 2, '29-Nov-2026, 1:00 PM IST');

    expect(doc.pages.length).toBe(2);

    const buffer = doc.toBuffer();
    const pdfText = buffer.toString('utf-8');

    // Verifies that placeholder __TOTAL_PAGES__ was dynamically replaced with "2"
    expect(pdfText).toContain('Page 1 of 2');
    expect(pdfText).toContain('Page 2 of 2');
    expect(pdfText).not.toContain('__TOTAL_PAGES__');
  });

  it('renders vector shapes, rounded rectangles, and lines accurately', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    // Filled rect
    page.drawRect(50, 50, 100, 40, { fill: COLORS.primaryLight, stroke: COLORS.primary, lineWidth: 1 });
    // Rounded rect
    page.drawRoundedRect(200, 50, 120, 50, 5, { fill: COLORS.slate50, stroke: COLORS.slate200 });

    const rawStream = page.content.join('\n');
    expect(rawStream).toContain('re'); // PDF rectangle operator
    expect(rawStream).toContain('c'); // PDF cubic bezier curve operator for rounded corners
    expect(rawStream).toContain('B'); // Fill and stroke operator
  });

  it('measures text and wraps long multi-line paragraphs cleanly', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    const longText =
      'ProcessLens provides enterprise-grade automated process discovery, SOP conformance checking, and root-cause intelligence for complex workflows.';

    const startY = 100;
    const endY = page.drawWrappedText(longText, 50, startY, 200, {
      font: 'Helvetica',
      size: 9,
      lineHeight: 12,
    });

    expect(endY).toBeGreaterThan(startY);
  });

  it('renders structured tables with alternating rows and headers', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    const columns = [
      { header: 'Step', width: 100 },
      { header: 'Duration', width: 80, align: 'right' as const },
      { header: 'Status', width: 80, align: 'center' as const },
    ];

    const rows = [
      ['Intake', '12.5 min', 'PASS'],
      ['Review', '45.0 min', 'DELAY'],
      ['Approval', '8.2 min', 'PASS'],
    ];

    const endY = drawTable(page, columns, rows, { startY: 80 });
    expect(endY).toBeGreaterThan(80);

    const stream = page.content.join('\n');
    expect(stream).toContain('(Intake)');
    expect(stream).toContain('(45.0 min)');
    expect(stream).toContain('(DELAY)');
  });

  it('draws vector horizontal bar charts with relative scaling', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    const items = [
      { label: 'Review Stage', value: 120, unit: 'min' },
      { label: 'Intake Stage', value: 40, unit: 'min' },
      { label: 'Dispatch Stage', value: 80, unit: 'min' },
    ];

    const endY = drawHorizontalBarChart(page, items, { width: 300 });
    expect(endY).toBeGreaterThan(page.margins.top);

    const stream = page.content.join('\n');
    expect(stream).toContain('(Review Stage)');
    expect(stream).toContain('(120 min)');
  });

  it('draws visual process flowchart with node sequences', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    const nodes = [
      { label: 'Intake', sub: 'Wait: 5m' },
      { label: 'Triage', sub: 'Wait: 12m' },
      { label: 'Resolution', sub: 'Wait: 30m' },
    ];

    const endY = drawProcessFlowchart(page, nodes);
    expect(endY).toBeGreaterThan(page.margins.top);

    const stream = page.content.join('\n');
    expect(stream).toContain('(Intake)');
    expect(stream).toContain('(Resolution)');
  });

  it('guarantees 100% exact byte offsets in cross-reference (xref) table', () => {
    const doc = new PdfDocument();
    const p1 = doc.currentPage;
    p1.drawText('Sample Page 1 Content', 50, 50);

    const p2 = doc.addPage();
    p2.drawText('Sample Page 2 Content', 50, 50);

    const buffer = doc.toBuffer();
    const rawString = buffer.toString('utf-8');

    const startXrefIdx = rawString.lastIndexOf('startxref');
    expect(startXrefIdx).toBeGreaterThan(0);

    const linesAfterStartXref = rawString.slice(startXrefIdx).split('\n');
    const reportedXrefOffset = parseInt(linesAfterStartXref[1], 10);
    expect(Number.isFinite(reportedXrefOffset)).toBe(true);

    // Verify xref table is located at reported byte offset
    const xrefHeader = buffer.subarray(reportedXrefOffset, reportedXrefOffset + 4).toString('utf-8');
    expect(xrefHeader).toBe('xref');

    const xrefSection = buffer.subarray(reportedXrefOffset).toString('utf-8');
    const xrefLines = xrefSection.split('\n');
    const [startObj, totalCount] = xrefLines[1].split(' ').map(Number);
    expect(startObj).toBe(0);
    expect(totalCount).toBeGreaterThan(1);

    // Verify every object offset in the xref table points directly to "X 0 obj"
    // xrefLines[0] is 'xref', xrefLines[1] is '0 N', xrefLines[2] is entry for obj 0
    // so entry for obj i is at index 2 + i
    for (let i = 1; i < totalCount; i++) {
      const entryLine = xrefLines[2 + i];
      const offset = parseInt(entryLine.split(' ')[0], 10);
      const targetStr = `${i} 0 obj`;
      const actualBytes = buffer.subarray(offset, offset + targetStr.length).toString('utf-8');
      expect(actualBytes).toBe(targetStr);
    }
  });

  it('protects against cell overflow with long activity names and descriptions', () => {
    const doc = new PdfDocument();
    const page = doc.currentPage;

    const longActivityName = 'Very_Long_Activity_Name_Exceeding_Column_Width_Significantly_To_Ensure_No_Text_Overlap_Across_Columns_In_Audit_Tables';
    const columns = [
      { header: 'Step', width: 80 },
      { header: 'Name', width: 100 },
      { header: 'Count', width: 50 },
    ];
    const rows = [['1', longActivityName, '10']];

    drawTable(page, columns, rows);
    const content = page.content.join('\n');

    // Confirm long text was cleanly truncated with ellipsis and did not bleed
    expect(content).toContain('...');
    expect(content).not.toContain(longActivityName); // Full uncut text must not be rendered
  });
});
