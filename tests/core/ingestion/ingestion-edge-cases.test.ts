import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { ingestWorkbook } from '../../../src/core/ingestion';
import type { ParseOptions } from '../../../src/contracts/handoff';

const defaultOptions: ParseOptions = {
  datasetId: 'test-dataset-id',
  scenario: 'procurement',
  maxUploadBytes: 10 * 1024 * 1024,
  maxEventRows: 50000,
  maxExpandedBytes: 100 * 1024 * 1024,
  maxArchiveEntries: 2000,
};

async function buildValidWorkbookBuffer(customizer?: (wb: ExcelJS.Workbook) => void): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();

  // Employees
  const empSheet = wb.addWorksheet('Employees');
  empSheet.addRow(['actor_id', 'department', 'role', 'site']);
  empSheet.addRow(['A1', 'Finance', 'Approver', 'Pune']);
  empSheet.addRow(['A2', 'Procurement', 'Buyer', 'Bengaluru']);

  // Cases
  const casesSheet = wb.addWorksheet('Cases');
  casesSheet.addRow(['case_id', 'priority', 'complexity', 'opened_at', 'status', 'route_authorization', 'channel', 'site']);
  casesSheet.addRow(['C1', 'High', 'Low', '2026-08-19 10:00:00', 'Completed', 'Standard', 'Email', 'Pune']);
  casesSheet.addRow(['C2', 'Medium', 'Medium', '2026-08-19 11:00:00', 'In progress', 'Approved', 'Portal', 'Bengaluru']);

  // SOP
  const sopSheet = wb.addWorksheet('SOP');
  sopSheet.addRow(['route', 'sequence', 'activity', 'control']);
  sopSheet.addRow(['Standard', 1, 'Request', 'Required']);
  sopSheet.addRow(['Standard', 2, 'Budget review', 'Required']);
  sopSheet.addRow(['Standard', 3, 'Invoice match', 'Mandatory']);
  sopSheet.addRow(['Standard', 4, 'Payment', 'Required']);

  // Policies
  const polSheet = wb.addWorksheet('Policies');
  polSheet.addRow(['rule', 'description']);
  polSheet.addRow(['P1', 'Pair Start and Complete by case_id and step_instance; sort by timestamp.']);
  polSheet.addRow(['P2', 'Wait = start minus prior completion; first wait uses opened_at.']);
  polSheet.addRow(['P3', 'Alternative route requires route_authorization=Approved.']);
  polSheet.addRow(['P4', 'Incomplete cases are not completed violations.']);
  polSheet.addRow(['P5', 'Repeat approval or rework requires investigation, not automatic violation.']);

  // Event_Log
  const eventSheet = wb.addWorksheet('Event_Log');
  eventSheet.addRow(['event_id', 'case_id', 'activity', 'lifecycle', 'timestamp', 'actor_id', 'department', 'system', 'step_instance']);
  eventSheet.addRow(['E1', 'C1', 'Request', 'Start', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
  eventSheet.addRow(['E2', 'C1', 'Request', 'Complete', '2026-08-19 10:15:00', 'A2', 'Procurement', 'ERP', '1']);

  if (customizer) {
    customizer(wb);
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

describe('Ingestion Edge Cases & Validation (T07-T09, T21)', () => {
  it('rejects when required sheet is missing (MISSING_SHEET)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      // Remove SOP sheet
      const sop = wb.getWorksheet('SOP')!;
      wb.removeWorksheet(sop.id);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('rejected');
    expect(res.report.datasetId).toBeNull();
    expect(res.dataset).toBeNull();
    expect(res.report.issues.some((i) => i.code === 'MISSING_SHEET')).toBe(true);
  });

  it('rejects when duplicate headers exist in a sheet (BAD_HEADER)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // Replace header row with duplicate column
      const row1 = ws.getRow(1);
      row1.values = ['event_id', 'case_id', 'activity', 'activity', 'timestamp', 'actor_id', 'department', 'system', 'step_instance'];
      row1.commit();
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('rejected');
    expect(res.report.issues.some((i) => i.code === 'BAD_HEADER')).toBe(true);
  });

  it('rejects when required header is missing (BAD_HEADER)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Cases')!;
      const row1 = ws.getRow(1);
      row1.values = ['case_id', 'priority', 'complexity', 'opened_at', 'status', 'channel', 'site']; // missing route_authorization
      row1.commit();
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('rejected');
    expect(res.report.issues.some((i) => i.code === 'BAD_HEADER')).toBe(true);
  });

  it('correctly maps reordered columns by header name', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Cases')!;
      // Reorder columns in rows 1 and 2
      const row1 = ws.getRow(1);
      row1.values = ['site', 'channel', 'case_id', 'status', 'route_authorization', 'priority', 'complexity', 'opened_at'];
      row1.commit();

      const row2 = ws.getRow(2);
      row2.values = ['Pune', 'Email', 'C1', 'Completed', 'Standard', 'High', 'Low', '2026-08-19 10:00:00'];
      row2.commit();
      ws.getRow(3).values = ['Bengaluru', 'Portal', 'C2', 'In progress', 'Approved', 'Medium', 'Medium', '2026-08-19 11:00:00'];
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('ready');
    expect(res.dataset).not.toBeNull();
    const c1 = res.dataset!.cases.find((c) => c.caseId === 'C1');
    expect(c1).toBeDefined();
    expect(c1!.site).toBe('Pune');
    expect(c1!.channel).toBe('Email');
    expect(c1!.status).toBe('Completed');
  });

  it('handles identical duplicate events (DUPLICATE_IDENTICAL): keeps one, marks duplicate ignored', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // Add exact identical row for E1
      ws.addRow(['E1', 'C1', 'Request', 'Start', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('ready'); // warnings only
    expect(res.report.counts.rawEvents).toBe(3);
    expect(res.report.counts.accepted).toBe(2);
    expect(res.report.counts.ignored).toBe(1);
    expect(res.report.counts.quarantined).toBe(0);
    expect(res.report.counts.rawEvents).toBe(res.report.counts.accepted + res.report.counts.ignored + res.report.counts.quarantined);

    expect(res.report.issues.some((i) => i.code === 'DUPLICATE_IDENTICAL')).toBe(true);
    expect(res.dataset!.events).toHaveLength(2);
  });

  it('handles conflicting duplicate event IDs (DUPLICATE_CONFLICT): quarantines unsafe evidence', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // Add conflicting row with same event_id E1 but different activity
      ws.addRow(['E1', 'C1', 'Budget review', 'Start', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('partial');
    expect(res.report.counts.rawEvents).toBe(3);
    // Both occurrences of conflicting E1 are quarantined!
    expect(res.report.counts.quarantined).toBe(2);
    expect(res.report.counts.accepted).toBe(1); // Only E2 remains accepted
    expect(res.report.counts.ignored).toBe(0);
    expect(res.report.counts.rawEvents).toBe(res.report.counts.accepted + res.report.counts.ignored + res.report.counts.quarantined);

    expect(res.report.issues.some((i) => i.code === 'DUPLICATE_CONFLICT')).toBe(true);
  });

  it('quarantines orphan case events (ORPHAN_CASE)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // Case C999 does not exist in Cases
      ws.addRow(['E3', 'C999', 'Request', 'Start', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('partial');
    expect(res.report.counts.quarantined).toBe(1);
    expect(res.report.counts.accepted).toBe(2);
    expect(res.report.issues.some((i) => i.code === 'ORPHAN_CASE')).toBe(true);
  });

  it('quarantines events with invalid timestamp (INVALID_TIMESTAMP)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // Invalid date Feb 29 2026
      ws.addRow(['E3', 'C1', 'Request', 'Start', '2026-02-29 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('partial');
    expect(res.report.counts.quarantined).toBe(1);
    expect(res.report.issues.some((i) => i.code === 'INVALID_TIMESTAMP')).toBe(true);
  });

  it('quarantines events with bad lifecycle value (BAD_LIFECYCLE)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      ws.addRow(['E3', 'C1', 'Request', 'Pause', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('partial');
    expect(res.report.counts.quarantined).toBe(1);
    expect(res.report.issues.some((i) => i.code === 'BAD_LIFECYCLE')).toBe(true);
  });

  it('produces warning for unknown actor while accepting usable event evidence (UNKNOWN_ACTOR)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // A999 not in Employees
      ws.addRow(['E3', 'C1', 'Request', 'Start', '2026-08-19 10:05:00', 'A999', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('ready');
    expect(res.report.counts.accepted).toBe(3);
    expect(res.report.counts.quarantined).toBe(0);
    expect(res.report.issues.some((i) => i.code === 'UNKNOWN_ACTOR')).toBe(true);
    expect(res.dataset!.events.some((e) => e.eventId === 'E3')).toBe(true);
  });

  it('produces warning for unknown activity while preserving review evidence (UNKNOWN_ACTIVITY)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      // Unknown activity "Custom review" not in SOP
      ws.addRow(['E3', 'C1', 'Custom review', 'Start', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('ready');
    expect(res.report.counts.accepted).toBe(3);
    expect(res.report.counts.quarantined).toBe(0);
    expect(res.report.issues.some((i) => i.code === 'UNKNOWN_ACTIVITY')).toBe(true);
    expect(res.dataset!.events.some((e) => e.eventId === 'E3')).toBe(true);
  });

  it('rejects unsupported policy semantics (UNSUPPORTED_POLICY)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Policies')!;
      ws.addRow(['P6', 'All invoices must be settled strictly within 2 hours or penalty applied.']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('rejected');
    expect(res.report.issues.some((i) => i.code === 'UNSUPPORTED_POLICY')).toBe(true);
  });

  it('rejects invalid SOP configuration (INVALID_SOP)', async () => {
    const bytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('SOP')!;
      // Duplicate sequence 2 with different activity
      ws.addRow(['Standard', 2, 'Different activity', 'Required']);
    });

    const res = await ingestWorkbook(bytes, defaultOptions);
    expect(res.report.status).toBe('rejected');
    expect(res.report.issues.some((i) => i.code === 'INVALID_SOP')).toBe(true);
  });

  it('enforces configurable event row bounds', async () => {
    const bytes = await buildValidWorkbookBuffer();
    const constrainedOptions: ParseOptions = {
      ...defaultOptions,
      maxEventRows: 1, // only 1 allowed, but workbook has 2 events
    };

    const res = await ingestWorkbook(bytes, constrainedOptions);
    expect(res.report.status).toBe('rejected');
    expect(res.report.issues.some((i) => i.code === 'ROW_LIMIT_EXCEEDED')).toBe(true);
  });

  it('preserves stable normalized business content and source provenance under equivalent shuffled input', async () => {
    // Normal order: E1 then E2
    const normalBytes = await buildValidWorkbookBuffer();
    const normalRes = await ingestWorkbook(normalBytes, defaultOptions);
    expect(normalRes.report.status).toBe('ready');

    // Shuffled order: E2 then E1
    const shuffledBytes = await buildValidWorkbookBuffer((wb) => {
      const ws = wb.getWorksheet('Event_Log')!;
      const r2 = ws.getRow(2);
      r2.values = ['E2', 'C1', 'Request', 'Complete', '2026-08-19 10:15:00', 'A2', 'Procurement', 'ERP', '1'];
      r2.commit();
      const r3 = ws.getRow(3);
      r3.values = ['E1', 'C1', 'Request', 'Start', '2026-08-19 10:05:00', 'A2', 'Procurement', 'ERP', '1'];
      r3.commit();
    });
    const shuffledRes = await ingestWorkbook(shuffledBytes, defaultOptions);
    expect(shuffledRes.report.status).toBe('ready');

    // Both should contain the same set of event IDs and case IDs
    const normalEventIds = normalRes.dataset!.events.map((e) => e.eventId).sort();
    const shuffledEventIds = shuffledRes.dataset!.events.map((e) => e.eventId).sort();
    expect(normalEventIds).toEqual(shuffledEventIds);

    // Provenance is retained: row references reflect the actual positions in the sheet
    const normalE1 = normalRes.dataset!.events.find((e) => e.eventId === 'E1')!;
    const shuffledE1 = shuffledRes.dataset!.events.find((e) => e.eventId === 'E1')!;
    expect(normalE1.sourceRow).toBe(2);
    expect(shuffledE1.sourceRow).toBe(3);
  });
});
