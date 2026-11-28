import ExcelJS from 'exceljs';
export async function unseenWorkbook(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const sheet = (name: string, rows: unknown[][]) => { const ws = wb.addWorksheet(name); rows.forEach(r => ws.addRow(r)); };
  sheet('Employees', [['actor_id', 'department', 'role', 'site'], ['Archivist', 'Archive', 'Specialist', 'Oslo']]);
  sheet('Cases', [['case_id', 'priority', 'complexity', 'opened_at', 'status', 'route_authorization', 'channel', 'site'],
    ['-123', 'High', 'Low', '2026-02-03T09:00:00Z', 'Completed', 'Standard', 'Courier', 'Oslo'],
    ['ARCH-GAP', 'High', 'Low', '2026-02-03T09:00:00Z', 'Completed', 'Standard', 'Courier', 'Oslo'],
    ['ARCH-ALT', 'Low', 'High', '2026-02-03T09:00:00Z', 'Completed', 'Approved', 'Drone', 'Bern'],
    ['ARCH-OPEN', 'Low', 'Low', '2026-02-03T09:00:00Z', 'In progress', 'Standard', 'Courier', 'Oslo']]);
  sheet('SOP', [['route', 'sequence', 'activity', 'control'], ['Standard', 1, 'Acquire archive', 'Mandatory'], ['Standard', 2, 'Scan archive', 'Required'], ['Standard', 3, 'Seal archive', 'Mandatory'], ['Alternative', 1, 'Acquire archive', 'Mandatory'], ['Alternative', 2, 'Optical capture', 'Required'], ['Alternative', 3, 'Seal archive', 'Mandatory']]);
  sheet('Policies', [['rule', 'description'], ['P1', 'Pair Start and Complete by case_id and step_instance; sort by timestamp.'], ['P2', 'Wait = start minus prior completion; first wait uses opened_at.'], ['P3', 'Alternative route requires route_authorization=Approved.'], ['P4', 'Incomplete cases are not completed violations.'], ['P5', 'Repeat approval or rework requires investigation, not automatic violation.']]);
  const rows: unknown[][] = [['event_id', 'case_id', 'activity', 'lifecycle', 'timestamp', 'actor_id', 'department', 'system', 'step_instance']];
  const epoch = Date.parse('2026-02-03T09:00:00Z');
  const add = (id: string, activity: string, step: number, start: number, end: number | null) => {
    for (const [kind, minutes] of [['Start', start], ['Complete', end]] as const) if (minutes !== null) rows.push([`${id}-${step}-${kind}`, id, activity, kind, new Date(epoch + minutes * 60000).toISOString(), 'Archivist', 'Archive', 'Vault', String(step)]);
  };
  add('-123', 'Acquire archive', 1, 5, 15); add('-123', 'Scan archive', 2, 30, 40); add('-123', 'Seal archive', 3, 70, 90);
  add('ARCH-GAP', 'Acquire archive', 1, 5, 15); add('ARCH-GAP', 'Scan archive', 2, 30, 40);
  add('ARCH-ALT', 'Acquire archive', 1, 5, 15); add('ARCH-ALT', 'Optical capture', 2, 20, 25); add('ARCH-ALT', 'Seal archive', 3, 30, 35);
  add('ARCH-OPEN', 'Acquire archive', 1, 5, null);
  // Deliberately shuffled rows ensure pairing comes from evidence, not workbook order.
  sheet('Event_Log', [rows[0], ...rows.slice(1).reverse()]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
