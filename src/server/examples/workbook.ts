import ExcelJS from 'exceljs';
import JSZip from 'jszip';

export { EXAMPLE_DATASET_ID, EXAMPLE_NAME } from '@/lib/example';

/** Authored teaching data. All displayed results are computed by the real engine. */
export async function buildExampleWorkbook(template = false): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ProcessLens';
  workbook.created = new Date('2026-11-01T00:00:00Z');
  workbook.modified = workbook.created;
  const sheet = (name: string, rows: (string | number)[][]) => {
    const ws = workbook.addWorksheet(name);
    rows.forEach(row => ws.addRow(row));
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF172338' } };
    ws.columns.forEach(column => { column.width = 24; });
  };
  sheet('Employees', [
    ['actor_id', 'department', 'role', 'site'],
    ['requester', 'Operations', 'Requester', 'Mumbai'],
    ['reviewer', 'Finance', 'Approver', 'Mumbai'],
    ['buyer', 'Procurement', 'Buyer', 'Pune'],
  ]);
  sheet('SOP', [
    ['route', 'sequence', 'activity', 'control'],
    ['Standard', 1, 'Submit request', 'Required'],
    ['Standard', 2, 'Budget approval', 'Mandatory'],
    ['Standard', 3, 'Create purchase order', 'Required'],
    ['Standard', 4, 'Confirm receipt', 'Mandatory'],
  ]);
  sheet('Policies', [
    ['rule', 'description'],
    ['P1', 'Pair Start and Complete by case_id and step_instance; sort by timestamp.'],
    ['P2', 'Wait = start minus prior completion; first wait uses opened_at.'],
    ['P3', 'Alternative route requires route_authorization=Approved.'],
    ['P4', 'Incomplete cases are not completed violations.'],
    ['P5', 'Repeat approval or rework requires investigation, not automatic violation.'],
  ]);
  const cases: (string | number)[][] = [['case_id', 'priority', 'complexity', 'opened_at', 'status', 'route_authorization', 'channel', 'site']];
  const events: (string | number)[][] = [['event_id', 'case_id', 'activity', 'lifecycle', 'timestamp', 'actor_id', 'department', 'system', 'step_instance']];
  const count = template ? 1 : 36;
  for (let i = 1; i <= count; i++) {
    const caseId = `SAMPLE-${String(i).padStart(3, '0')}`;
    const openedAt = Date.parse('2026-11-01T03:30:00Z') + (i - 1) * 8 * 60 * 60 * 1000;
    const incomplete = !template && i > 30;
    const missingControl = !template && [8, 16, 24].includes(i);
    const site = i % 2 === 0 ? 'Mumbai' : 'Pune';
    cases.push([caseId, i % 3 === 0 ? 'High' : 'Medium', i % 3 === 0 ? 'Complex' : 'Simple', new Date(openedAt).toISOString(), incomplete ? 'In progress' : 'Completed', 'Standard', 'Portal', site]);
    let previous = 0;
    const activities = ['Submit request', 'Budget approval', 'Create purchase order', 'Confirm receipt'];
    activities.forEach((activity, index) => {
      if ((missingControl && index === 1) || (incomplete && index > 1)) return;
      const wait = index === 1 ? (i % 3 === 0 ? 110 : 55) + (i % 5) * 5 : 5 + i % 4;
      const duration = [12, 18, 15, 10][index];
      const start = previous + wait;
      const end = start + duration;
      const actor = index === 1 ? 'reviewer' : index === 2 ? 'buyer' : 'requester';
      for (const [lifecycle, minute] of [['Start', start], ['Complete', end]] as const) {
        if (incomplete && index === 1 && lifecycle === 'Complete') continue;
        events.push([`${caseId}-${index + 1}-${lifecycle}`, caseId, activity, lifecycle, new Date(openedAt + minute * 60000).toISOString(), actor, index === 1 ? 'Finance' : index === 2 ? 'Procurement' : 'Operations', 'Example ERP', String(index + 1)]);
      }
      previous = end;
    });
  }
  sheet('Cases', cases);
  sheet('Event_Log', events);
  sheet('Read_me', [
    ['ProcessLens sample workbook', 'Instructions'],
    ['Data source', 'Fictional teaching data, not company or benchmark results.'],
    ['Getting started', 'Replace the sample rows in Cases, Employees and Event_Log with your data.'],
    ['Process rules', 'Update SOP to match your routes. Keep supported policy descriptions.'],
    ['Timestamps', 'Use ISO 8601 timestamps with timezone, for example 2026-11-01T09:00:00+05:30.'],
    ['Pairing', 'Each activity instance uses one step_instance with Start and Complete events.'],
    ['Limits', 'One .xlsx workbook, up to 10 MB and 50,000 event rows. No formulas, macros or external links.'],
  ]);
  const archive = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
  archive.forEach((_path, entry) => { entry.date = workbook.created; });
  return archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
