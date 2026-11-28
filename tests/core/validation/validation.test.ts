import { describe, expect, it } from 'vitest';
import { validateDataset } from '../../../src/core/validation';
import type { NormalizedDataset } from '../../../src/contracts';

function createValidDataset(): NormalizedDataset {
  return {
    datasetId: 'ds-test-val',
    inputHash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
    scenario: 'procurement',
    schemaVersion: '2',
    cases: [
      {
        caseId: 'C100',
        openedAtMs: 1700000000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Low',
        channel: 'Portal',
        site: 'Bengaluru',
      },
    ],
    employees: [
      { actorId: 'ACT1', department: 'Procurement', role: 'Buyer', site: 'Bengaluru' },
    ],
    sop: [
      { route: 'Standard', sequence: 1, activity: 'Request', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'Budget review', control: 'Required' },
    ],
    policies: [
      { rule: 'P1', description: 'Pair Start and Complete by case_id and step_instance; sort by timestamp.' },
      { rule: 'P2', description: 'Wait = start minus prior completion; first wait uses opened_at.' },
    ],
    events: [
      {
        eventId: 'EV1',
        caseId: 'C100',
        activity: 'Request',
        lifecycle: 'Start',
        tsMs: 1700000010000,
        actorId: 'ACT1',
        department: 'Procurement',
        system: 'ERP',
        stepInstance: '1',
        sourceRow: 2,
      },
      {
        eventId: 'EV2',
        caseId: 'C100',
        activity: 'Request',
        lifecycle: 'Complete',
        tsMs: 1700000020000,
        actorId: 'ACT1',
        department: 'Procurement',
        system: 'ERP',
        stepInstance: '1',
        sourceRow: 3,
      },
    ],
    sourceRecords: [],
    issues: [],
  };
}

describe('Standalone Dataset Validation (validateDataset)', () => {
  it('validates a correct dataset with zero fatal issues', () => {
    const ds = createValidDataset();
    const issues = validateDataset(ds);
    expect(issues.filter((i) => i.severity === 'fatal')).toHaveLength(0);
  });

  it('detects invalid case status', () => {
    const ds = createValidDataset();
    // @ts-expect-error testing invalid status
    ds.cases[0].status = 'InvalidStatus';
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'INVALID_STATUS')).toBe(true);
  });

  it('detects invalid SOP control enum', () => {
    const ds = createValidDataset();
    // @ts-expect-error testing invalid control enum
    ds.sop[0].control = 'Optional';
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'INVALID_SOP')).toBe(true);
  });

  it('detects duplicate sequence numbers on the same route', () => {
    const ds = createValidDataset();
    ds.sop.push({ route: 'Standard', sequence: 1, activity: 'DuplicateSeq', control: 'Required' });
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'INVALID_SOP')).toBe(true);
  });

  it('detects unsupported policy semantics', () => {
    const ds = createValidDataset();
    ds.policies.push({ rule: 'P9', description: 'All steps must finish in 10 minutes.' });
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'UNSUPPORTED_POLICY')).toBe(true);
  });

  it('detects orphan events in normalized dataset', () => {
    const ds = createValidDataset();
    ds.events.push({
      eventId: 'EV_ORPHAN',
      caseId: 'UNKNOWN_CASE',
      activity: 'Request',
      lifecycle: 'Start',
      tsMs: 1700000030000,
      actorId: 'ACT1',
      department: 'Procurement',
      system: 'ERP',
      stepInstance: '2',
      sourceRow: 4,
    });
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'ORPHAN_CASE')).toBe(true);
  });

  it('detects events with timestamp preceding case opened_at', () => {
    const ds = createValidDataset();
    // openedAtMs is 1700000000000, set event tsMs to earlier time
    ds.events[0].tsMs = 1699999999000;
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'EVENT_BEFORE_OPENING')).toBe(true);
  });

  it('detects unknown actors and activities with non-fatal warnings', () => {
    const ds = createValidDataset();
    ds.events[0].actorId = 'UNKNOWN_ACTOR_ID';
    ds.events[0].activity = 'Unknown Activity';
    const issues = validateDataset(ds);
    expect(issues.some((i) => i.code === 'UNKNOWN_ACTOR' && i.severity === 'warning')).toBe(true);
    expect(issues.some((i) => i.code === 'UNKNOWN_ACTIVITY' && i.severity === 'warning')).toBe(true);
  });
});
