import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult, Event, NormalizedDataset, SOPStep } from '../../../src/contracts';
import { complianceGuard, evaluateConformance } from '../../../src/core/compliance';
import { resolveEvidence } from '../../../src/core/evidence';

describe('AB-04 Corrective Round Acceptance Probes', () => {
  const baseSOP: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Request', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Budget review', control: 'Required' },
    { route: 'Standard', sequence: 3, activity: 'Supplier selection', control: 'Required' },
    { route: 'Standard', sequence: 4, activity: 'Purchase order', control: 'Required' },
    { route: 'Standard', sequence: 5, activity: 'Goods receipt', control: 'Required' },
    { route: 'Standard', sequence: 6, activity: 'Invoice match', control: 'Mandatory' },
    { route: 'Standard', sequence: 7, activity: 'Payment approval', control: 'Required' },
    { route: 'Standard', sequence: 8, activity: 'Payment', control: 'Required' },

    { route: 'Approved Alternative', sequence: 1, activity: 'Request', control: 'Required' },
    { route: 'Approved Alternative', sequence: 2, activity: 'Budget review', control: 'Required' },
    { route: 'Approved Alternative', sequence: 3, activity: 'Fast track PO', control: 'Required' },
    { route: 'Approved Alternative', sequence: 4, activity: 'Goods receipt', control: 'Required' },
    { route: 'Approved Alternative', sequence: 5, activity: 'Invoice match', control: 'Mandatory' },
    { route: 'Approved Alternative', sequence: 6, activity: 'Payment approval', control: 'Required' },
    { route: 'Approved Alternative', sequence: 7, activity: 'Payment', control: 'Required' },
  ];

  function makeDataset(opts: {
    datasetId?: string;
    cases?: CaseInput[];
    events?: Event[];
    sop?: SOPStep[];
  }): NormalizedDataset {
    return {
      datasetId: opts.datasetId ?? 'DS-PROBE-01',
      inputHash: 'hash-probe',
      scenario: 'procurement',
      schemaVersion: '2',
      cases: opts.cases ?? [],
      events: opts.events ?? [],
      sop: opts.sop ?? baseSOP,
      policies: [],
      employees: [],
      sourceRecords: [],
      issues: [],
    };
  }

  function makeCaseResult(overrides: Partial<CaseResult>): CaseResult {
    return {
      caseId: 'CASE-P1',
      path: [],
      completedPath: [],
      activities: [],
      status: 'Completed',
      elapsedMin: 60,
      elapsedKind: 'final',
      longestWait: null,
      route: 'Unknown',
      flags: [],
      evidenceIds: [],
      dataQuality: 'complete',
      ...overrides,
    };
  }

  // P0-01: Incorrect final violation for Unknown status
  it('P0-01: does not label unknown status as a completed control violation', () => {
    const caseInput: CaseInput = {
      caseId: 'CASE-UNK',
      openedAtMs: 1000,
      status: 'Unknown',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    // Missing 'Invoice match'
    const caseResult = makeCaseResult({
      caseId: 'CASE-UNK',
      status: 'Unknown',
      path: ['Request', 'Budget review'],
      completedPath: ['Request', 'Budget review'],
    });
    const dataset = makeDataset({ cases: [caseInput] });

    const [res] = evaluateConformance({ dataset, cases: [caseResult] });
    expect(res.verdict).not.toBe('control-gap');
    expect(res.verdict).toBe('review');
    expect(res.limitations.some((l) => l.includes('Unknown'))).toBe(true);
  });

  // P0-02: Dataset identity and foreign evidence leakage
  it('P0-02: scopes finding dataset IDs to actual dataset identity', () => {
    const caseInput: CaseInput = {
      caseId: 'CASE-01',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = makeCaseResult({
      caseId: 'CASE-01',
      path: ['Request'],
      completedPath: ['Request'],
    });
    const dataset = makeDataset({ datasetId: 'REAL-DATASET-XYZ', cases: [caseInput] });

    const [res] = evaluateConformance({ dataset, cases: [caseResult] });
    expect(res.findings.length).toBeGreaterThan(0);
    expect(res.findings.every((f) => f.datasetId === 'REAL-DATASET-XYZ')).toBe(true);
    expect(res.findings.some((f) => f.datasetId === 'unknown')).toBe(false);
  });

  it('P0-02: does not admit foreign case events or fabricated event IDs into evidenceIds', () => {
    const caseInput1: CaseInput = {
      caseId: 'CASE-A',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseInput2: CaseInput = {
      caseId: 'CASE-B',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const events: Event[] = [
      {
        eventId: 'EVT-CASE-A',
        caseId: 'CASE-A',
        activity: 'Request',
        lifecycle: 'Start',
        tsMs: 1000,
        actorId: 'ACT-1',
        department: 'Dept',
        system: 'Sys',
        stepInstance: 'S1',
        sourceRow: 1,
      },
      {
        eventId: 'EVT-CASE-B',
        caseId: 'CASE-B',
        activity: 'Request',
        lifecycle: 'Start',
        tsMs: 1000,
        actorId: 'ACT-2',
        department: 'Dept',
        system: 'Sys',
        stepInstance: 'S2',
        sourceRow: 2,
      },
    ];

    // Case A references its own event, foreign Case B's event, and a fabricated event
    const caseResultA = makeCaseResult({
      caseId: 'CASE-A',
      path: ['Request'],
      completedPath: ['Request'],
      evidenceIds: ['EVT-CASE-A', 'EVT-CASE-B', 'FABRICATED-999'],
    });

    const dataset = makeDataset({
      cases: [caseInput1, caseInput2],
      events,
    });

    const [resA] = evaluateConformance({ dataset, cases: [caseResultA] });
    expect(resA.evidenceIds).toContain('EVT-CASE-A');
    expect(resA.evidenceIds).not.toContain('EVT-CASE-B'); // Foreign case event rejected
    expect(resA.evidenceIds).not.toContain('FABRICATED-999'); // Fabricated event rejected

    // resolveEvidence must also reject foreign events
    const resolved = resolveEvidence(dataset, 'CASE-A', ['EVT-CASE-A', 'EVT-CASE-B', 'FABRICATED-999']);
    expect(resolved.map((e) => e.eventId)).toEqual(['EVT-CASE-A']);
  });

  // P0-03: Unsafe candidate route acceptance
  it('P0-03: rejects novel paths containing unknown operations as safe route candidates', () => {
    const pathWithUnknown = [...baseSOP.map((s) => s.activity), 'Unknown operation'];
    const evalRes = complianceGuard.evaluateCandidateRoute(pathWithUnknown, baseSOP, 'Approved');
    expect(evalRes.isSafe).toBe(false);
    expect(evalRes.isConforming).toBe(false);
    expect(evalRes.flags).toContain('UNKNOWN_ROUTE');
  });

  it('P0-03: rejects unauthorized alternative candidate routes as unsafe', () => {
    const altPath = [
      'Request',
      'Budget review',
      'Fast track PO',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const evalRes = complianceGuard.evaluateCandidateRoute(altPath, baseSOP, 'Standard'); // Unapproved!
    expect(evalRes.isSafe).toBe(false);
    expect(evalRes.isConforming).toBe(false);
    expect(evalRes.flags).toContain('UNAUTHORIZED_ALTERNATIVE');
    expect(complianceGuard.isUnauthorizedAlternative({
      caseId: 'test',
      route: 'Approved Alternative',
      expectedPath: altPath,
      observedPath: altPath,
      applicableRuleIds: [],
      flags: evalRes.flags,
      evidenceIds: [],
      quality: 'complete',
      verdict: evalRes.verdict,
      findings: [],
      limitations: [],
    })).toBe(true);
  });

  it('P0-03: rejects deviated candidate routes even when mandatory activities are present', () => {
    // Has all mandatory and required steps but in deviated/extra order
    const deviatedPath = [
      'Request',
      'Supplier selection',
      'Budget review',
      'Purchase order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const evalRes = complianceGuard.evaluateCandidateRoute(deviatedPath, baseSOP, 'Approved');
    expect(evalRes.isSafe).toBe(false);
    expect(evalRes.isConforming).toBe(false);
  });

  // P0-04: Repeated mandatory controls
  it('P0-04: does not reuse a single mandatory occurrence to satisfy two SOP occurrences', () => {
    const doubleMandatorySOP: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Request', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'Budget review', control: 'Mandatory' },
      { route: 'Standard', sequence: 3, activity: 'Supplier selection', control: 'Required' },
      { route: 'Standard', sequence: 4, activity: 'Budget review', control: 'Mandatory' }, // second occurrence!
      { route: 'Standard', sequence: 5, activity: 'Purchase order', control: 'Required' },
    ];

    const caseInput: CaseInput = {
      caseId: 'CASE-REP-MAND',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };

    // Only ONE 'Budget review' completed
    const caseResult = makeCaseResult({
      caseId: 'CASE-REP-MAND',
      status: 'Completed',
      path: ['Request', 'Budget review', 'Supplier selection', 'Purchase order'],
      completedPath: ['Request', 'Budget review', 'Supplier selection', 'Purchase order'],
    });

    const dataset = makeDataset({
      cases: [caseInput],
      sop: doubleMandatorySOP,
    });

    const [res] = evaluateConformance({ dataset, cases: [caseResult] });
    expect(res.flags).toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('control-gap');
  });

  it('P0-04: correctly satisfies multiple mandatory occurrences when distinct occurrences exist', () => {
    const doubleMandatorySOP: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Request', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'Budget review', control: 'Mandatory' },
      { route: 'Standard', sequence: 3, activity: 'Supplier selection', control: 'Required' },
      { route: 'Standard', sequence: 4, activity: 'Budget review', control: 'Mandatory' },
      { route: 'Standard', sequence: 5, activity: 'Purchase order', control: 'Required' },
    ];

    const caseInput: CaseInput = {
      caseId: 'CASE-REP-MAND-2',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };

    // TWO 'Budget review' occurrences completed
    const caseResult = makeCaseResult({
      caseId: 'CASE-REP-MAND-2',
      status: 'Completed',
      path: ['Request', 'Budget review', 'Supplier selection', 'Budget review', 'Purchase order'],
      completedPath: ['Request', 'Budget review', 'Supplier selection', 'Budget review', 'Purchase order'],
    });

    const dataset = makeDataset({
      cases: [caseInput],
      sop: doubleMandatorySOP,
    });

    const [res] = evaluateConformance({ dataset, cases: [caseResult] });
    expect(res.flags).not.toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('conforming');
  });

  // P0-05: Preservation of pre-existing case flags
  it('P0-05: preserves pre-existing reconstruction and timing flags during evaluation', () => {
    const caseInput: CaseInput = {
      caseId: 'CASE-TIM-FLAGS',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = makeCaseResult({
      caseId: 'CASE-TIM-FLAGS',
      path: ['Request', 'Budget review', 'Supplier selection', 'Purchase order', 'Goods receipt', 'Invoice match', 'Payment approval', 'Payment'],
      completedPath: ['Request', 'Budget review', 'Supplier selection', 'Purchase order', 'Goods receipt', 'Invoice match', 'Payment approval', 'Payment'],
      flags: ['EVIDENCE_GAP'],
    });
    const dataset = makeDataset({ cases: [caseInput] });

    const [res] = evaluateConformance({ dataset, cases: [caseResult] });
    expect(res.flags).toContain('EVIDENCE_GAP');
    expect(res.flags).toContain('STANDARD_PATH');
  });
});
