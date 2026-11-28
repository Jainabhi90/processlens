import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult, Event, NormalizedDataset, SOPStep } from '../../../src/contracts';
import { complianceGuard, evaluateCaseConformance, evaluateConformance } from '../../../src/core/compliance';

describe('AB-04 Universal SOP Conformance & Compliance Decision Engine', () => {
  // Generic SOP definition (Procurement Scenario)
  const procurementSOP: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Request', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Budget review', control: 'Required' },
    { route: 'Standard', sequence: 3, activity: 'Supplier selection', control: 'Required' },
    { route: 'Standard', sequence: 4, activity: 'Purchase order', control: 'Required' },
    { route: 'Standard', sequence: 5, activity: 'Goods receipt', control: 'Required' },
    { route: 'Standard', sequence: 6, activity: 'Invoice match', control: 'Mandatory' },
    { route: 'Standard', sequence: 7, activity: 'Payment approval', control: 'Required' },
    { route: 'Standard', sequence: 8, activity: 'Payment', control: 'Required' },

    // Alternative replaces Supplier selection + Purchase order with Framework supplier order
    { route: 'Framework supplier order', sequence: 1, activity: 'Request', control: 'Required' },
    { route: 'Framework supplier order', sequence: 2, activity: 'Budget review', control: 'Required' },
    { route: 'Framework supplier order', sequence: 3, activity: 'Framework supplier order', control: 'Required' },
    { route: 'Framework supplier order', sequence: 4, activity: 'Goods receipt', control: 'Required' },
    { route: 'Framework supplier order', sequence: 5, activity: 'Invoice match', control: 'Mandatory' },
    { route: 'Framework supplier order', sequence: 6, activity: 'Payment approval', control: 'Required' },
    { route: 'Framework supplier order', sequence: 7, activity: 'Payment', control: 'Required' },
  ];

  const policies = [
    { rule: 'P1', description: 'Pair Start and Complete by case_id and step_instance; sort by timestamp.' },
    { rule: 'P2', description: 'Wait = start minus prior completion; first wait uses opened_at.' },
    { rule: 'P3', description: 'Alternative route requires route_authorization=Approved.' },
    { rule: 'P4', description: 'Incomplete cases are not completed violations.' },
    { rule: 'P5', description: 'Repeat approval or rework requires investigation, not automatic violation.' },
  ];

  function createMockDataset(cases: CaseInput[], events: Event[], sop: SOPStep[] = procurementSOP): NormalizedDataset {
    return {
      datasetId: 'DATASET-01',
      inputHash: 'hash-abc',
      scenario: 'procurement',
      schemaVersion: '2',
      events,
      cases,
      sop,
      policies,
      employees: [],
      sourceRecords: [],
      issues: [],
    };
  }

  function createMockCaseResult(overrides: Partial<CaseResult>): CaseResult {
    return {
      caseId: 'CASE-01',
      path: [],
      completedPath: [],
      activities: [],
      status: 'Completed',
      elapsedMin: 100,
      elapsedKind: 'final',
      longestWait: null,
      route: 'Unknown',
      flags: [],
      evidenceIds: [],
      dataQuality: 'complete',
      ...overrides,
    };
  }

  // 1. Completed exact standard route
  it('1. Completed exact standard route -> STANDARD_PATH, conforming', () => {
    const standardPath = [
      'Request',
      'Budget review',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-01',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'High',
      complexity: 'Medium',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-01',
      path: standardPath,
      completedPath: standardPath,
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('STANDARD_PATH');
    expect(res.flags).not.toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('conforming');
    expect(res.route).toBe('Standard');
    expect(complianceGuard.isSafeConforming(res)).toBe(true);
  });

  // 2. Approved exact alternative
  it('2. Approved exact alternative -> APPROVED_ALTERNATIVE, conforming', () => {
    const altPath = [
      'Request',
      'Budget review',
      'Framework supplier order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-02',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Approved',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Portal',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-02',
      path: altPath,
      completedPath: altPath,
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('APPROVED_ALTERNATIVE');
    expect(res.flags).not.toContain('UNAUTHORIZED_ALTERNATIVE');
    expect(res.verdict).toBe('conforming');
    expect(complianceGuard.isSafeConforming(res)).toBe(true);
  });

  // 3. Unauthorized exact alternative
  it('3. Unauthorized exact alternative -> UNAUTHORIZED_ALTERNATIVE, review', () => {
    const altPath = [
      'Request',
      'Budget review',
      'Framework supplier order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-03',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard', // not Approved!
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Portal',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-03',
      path: altPath,
      completedPath: altPath,
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('UNAUTHORIZED_ALTERNATIVE');
    expect(res.flags).not.toContain('APPROVED_ALTERNATIVE');
    expect(res.verdict).toBe('review');
    expect(complianceGuard.isUnauthorizedAlternative(res)).toBe(true);
    expect(complianceGuard.isSafeConforming(res)).toBe(false);
  });

  // 4. Missing mandatory completion
  it('4. Missing mandatory completion on completed case with reliable evidence -> MISSING_MANDATORY, control-gap', () => {
    // Missing 'Invoice match'
    const pathWithoutMandatory = [
      'Request',
      'Budget review',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-04',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'High',
      complexity: 'High',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-04',
      path: pathWithoutMandatory,
      completedPath: pathWithoutMandatory,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('control-gap');
    expect(complianceGuard.hasMandatoryControlGap(res)).toBe(true);
    expect(res.findings.length).toBeGreaterThan(0);
    expect(res.findings[0].title).toContain('Invoice match');
  });

  // 5. Missing mandatory plus repeated activity
  it('5. Missing mandatory plus repeated activity -> coexisting flags', () => {
    const pathWithRepeat = [
      'Request',
      'Budget review',
      'Budget review', // repeated
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-05',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Medium',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-05',
      path: pathWithRepeat,
      completedPath: pathWithRepeat,
      activities: pathWithRepeat.map((name, i) => ({
        key: `A-${i}`,
        name,
        startMs: 1000 + i * 10,
        endMs: 1005 + i * 10,
        waitMin: 1,
        processMin: 5,
        startEventId: `EVT-S-${i}`,
        endEventId: `EVT-E-${i}`,
        flags: [],
      })),
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('MISSING_MANDATORY');
    expect(res.flags).toContain('REPEATED_ACTIVITY');
    expect(res.verdict).toBe('control-gap');
  });

  // 6. Mandatory-order gap
  it('6. Mandatory-order gap (mandatory control executed after later step) -> MANDATORY_ORDER_GAP, control-gap', () => {
    // Invoice match (seq 6) executed AFTER Payment approval (seq 7)
    const outOfOrderPath = [
      'Request',
      'Budget review',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Payment approval',
      'Invoice match',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-06',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Medium',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-06',
      path: outOfOrderPath,
      completedPath: outOfOrderPath,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('MANDATORY_ORDER_GAP');
    expect(res.verdict).toBe('control-gap');
    expect(complianceGuard.hasMandatoryControlGap(res)).toBe(true);
  });

  // 7. Required-step gap
  it('7. Required-step gap (missing non-mandatory step) -> REQUIRED_STEP_GAP, review', () => {
    // Missing 'Supplier selection' (Required, not Mandatory)
    const missingRequiredPath = [
      'Request',
      'Budget review',
      'Purchase order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-07',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-07',
      path: missingRequiredPath,
      completedPath: missingRequiredPath,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('REQUIRED_STEP_GAP');
    expect(res.flags).not.toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('review');
  });

  // 8. Ordinary ordering deviation
  it('8. Ordinary ordering deviation -> ORDER_DEVIATION, review', () => {
    // Swap Budget review and Request (both Required)
    const pathWithOrderDev = [
      'Budget review',
      'Request',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-08',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-08',
      path: pathWithOrderDev,
      completedPath: pathWithOrderDev,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('ORDER_DEVIATION');
    expect(res.flags).not.toContain('MANDATORY_ORDER_GAP');
    expect(res.verdict).toBe('review');
  });

  // 9. Repeated activity without control breach
  it('9. Repeated activity without control breach -> REPEATED_ACTIVITY, review, not automatic violation', () => {
    const pathWithRepeatedApproval = [
      'Request',
      'Budget review',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Invoice match',
      'Payment approval',
      'Payment approval', // repeated approval
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-09',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-09',
      path: pathWithRepeatedApproval,
      completedPath: pathWithRepeatedApproval,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('REPEATED_ACTIVITY');
    expect(res.flags).not.toContain('REWORK');
    expect(res.flags).not.toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('review');
  });

  // 10. Backtracking and rework
  it('10. Backtracking and rework -> REWORK and REPEATED_ACTIVITY', () => {
    // Backtrack to Budget review after Goods receipt
    const reworkPath = [
      'Request',
      'Budget review',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Budget review', // rework!
      'Invoice match',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-10',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-10',
      path: reworkPath,
      completedPath: reworkPath,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('REWORK');
    expect(res.flags).toContain('REPEATED_ACTIVITY');
    expect(res.verdict).toBe('review');
  });

  // 11. In-progress case with pending mandatory step
  it('11. In-progress case with pending mandatory step -> INCOMPLETE, pending control, never completed violation', () => {
    // In progress prefix before invoice match
    const prefixPath = ['Request', 'Budget review', 'Supplier selection'];
    const caseInput: CaseInput = {
      caseId: 'C-11',
      openedAtMs: 1000,
      status: 'In progress',
      routeAuthorization: '',
      priority: 'High',
      complexity: 'High',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-11',
      path: prefixPath,
      completedPath: prefixPath,
      status: 'In progress',
      elapsedKind: 'observed',
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('INCOMPLETE');
    expect(res.flags).not.toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('incomplete');
  });

  // 12. Corrupted evidence
  it('12. Corrupted evidence -> EVIDENCE_GAP, review instead of confirmed violation', () => {
    const pathMissingInvoiceMatch = [
      'Request',
      'Budget review',
      'Supplier selection',
      'Purchase order',
      'Goods receipt',
      'Payment approval',
      'Payment',
    ];
    const caseInput: CaseInput = {
      caseId: 'C-12',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'High',
      complexity: 'High',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-12',
      path: pathMissingInvoiceMatch,
      completedPath: pathMissingInvoiceMatch,
      flags: ['EVIDENCE_GAP'],
      dataQuality: 'partial',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('EVIDENCE_GAP');
    expect(res.flags).toContain('MISSING_MANDATORY');
    // Because evidence is corrupted, verdict must be review, NOT confirmed control-gap
    expect(res.verdict).toBe('review');
    expect(res.limitations.some((l) => l.includes('unreliable'))).toBe(true);
    expect(complianceGuard.hasUnreliableEvidence(res)).toBe(true);
  });

  // 13. Missing lifecycle pair
  it('13. Missing lifecycle pair (unpaired event in case flags) -> EVIDENCE_GAP', () => {
    const caseInput: CaseInput = {
      caseId: 'C-13',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-13',
      path: ['Request'],
      completedPath: [], // start was observed but incomplete
      flags: ['MISSING_PAIR'],
      dataQuality: 'partial',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('EVIDENCE_GAP');
    expect(res.quality).toBe('partial');
  });

  // 14. Unknown route
  it('14. Unknown route -> UNKNOWN_ROUTE, unknown verdict', () => {
    const unknownPath = ['Alien Activity X', 'Alien Activity Y'];
    const caseInput: CaseInput = {
      caseId: 'C-14',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-14',
      path: unknownPath,
      completedPath: unknownPath,
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('UNKNOWN_ROUTE');
    expect(res.verdict).toBe('unknown');
    expect(complianceGuard.isUnknownEligibility(res)).toBe(true);
  });

  // 15. Ambiguous reference route
  it('15. Ambiguous reference route -> reports common mandatory requirements across routes', () => {
    // Create an ambiguous SOP with Route A and Route B with equidistant matching
    const ambiguousSOP: SOPStep[] = [
      { route: 'Route Alpha', sequence: 1, activity: 'Start Step', control: 'Required' },
      { route: 'Route Alpha', sequence: 2, activity: 'Branch A', control: 'Required' },
      { route: 'Route Alpha', sequence: 3, activity: 'Audit Check', control: 'Mandatory' },
      { route: 'Route Alpha', sequence: 4, activity: 'End Step', control: 'Required' },

      { route: 'Route Beta', sequence: 1, activity: 'Start Step', control: 'Required' },
      { route: 'Route Beta', sequence: 2, activity: 'Branch B', control: 'Required' },
      { route: 'Route Beta', sequence: 3, activity: 'Audit Check', control: 'Mandatory' },
      { route: 'Route Beta', sequence: 4, activity: 'End Step', control: 'Required' },
    ];

    const caseInput: CaseInput = {
      caseId: 'C-15',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Approved',
      priority: 'Normal',
      complexity: 'Medium',
      channel: 'Web',
      site: 'Main',
    };
    // Observed only ['Start Step', 'End Step'] -> equidistant to Alpha and Beta, both missing Audit Check
    const caseResult = createMockCaseResult({
      caseId: 'C-15',
      path: ['Start Step', 'End Step'],
      completedPath: ['Start Step', 'End Step'],
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], [], ambiguousSOP);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.route).toContain('Ambiguous');
    expect(res.flags).toContain('MISSING_MANDATORY');
    expect(res.verdict).toBe('control-gap');
  });

  // 16. Multiple mandatory controls
  it('16. Multiple mandatory controls -> checks all mandatory steps', () => {
    const multiMandatorySOP: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Step 1', control: 'Mandatory' },
      { route: 'Standard', sequence: 2, activity: 'Step 2', control: 'Required' },
      { route: 'Standard', sequence: 3, activity: 'Step 3', control: 'Mandatory' },
    ];
    const caseInput: CaseInput = {
      caseId: 'C-16',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Medium',
      channel: 'Web',
      site: 'Main',
    };
    // Step 1 completed, Step 3 missing
    const caseResult = createMockCaseResult({
      caseId: 'C-16',
      path: ['Step 1', 'Step 2'],
      completedPath: ['Step 1', 'Step 2'],
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], [], multiMandatorySOP);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('MISSING_MANDATORY');
    expect(res.findings.some((f) => f.title.includes('Step 3'))).toBe(true);
    expect(res.findings.some((f) => f.title.includes('Step 1'))).toBe(false);
  });

  // 17. Scenario-independent control names (no hardcoded procurement names)
  it('17. Scenario-independent control names -> works with IT incident, onboarding, etc.', () => {
    const itIncidentSOP: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Report', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'Triage', control: 'Required' },
      { route: 'Standard', sequence: 3, activity: 'Validate', control: 'Mandatory' },
      { route: 'Standard', sequence: 4, activity: 'Resolve', control: 'Required' },
    ];
    const caseInput: CaseInput = {
      caseId: 'INC-01',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Critical',
      complexity: 'High',
      channel: 'Phone',
      site: 'DataCenter',
    };
    const caseResult = createMockCaseResult({
      caseId: 'INC-01',
      path: ['Report', 'Triage', 'Resolve'], // missed Validate
      completedPath: ['Report', 'Triage', 'Resolve'],
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], [], itIncidentSOP);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.flags).toContain('MISSING_MANDATORY');
    expect(res.findings[0].title).toContain('Validate');
  });

  // 18. Evidence reference resolution
  it('18. Evidence reference resolution -> matches events in dataset', () => {
    const events: Event[] = [
      {
        eventId: 'EVT-REAL-1',
        caseId: 'C-18',
        activity: 'Request',
        lifecycle: 'Start',
        tsMs: 1000,
        actorId: 'ACT-1',
        department: 'Dept',
        system: 'Sys',
        stepInstance: 'S1',
        sourceRow: 2,
      },
    ];
    const caseInput: CaseInput = {
      caseId: 'C-18',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-18',
      path: ['Request'],
      completedPath: ['Request'],
      evidenceIds: ['EVT-REAL-1'],
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], events);

    const res = evaluateCaseConformance(caseResult, dataset);
    expect(res.evidenceIds).toContain('EVT-REAL-1');
  });

  // 19. No fabricated missing-event references
  it('19. No fabricated missing-event references', () => {
    const caseInput: CaseInput = {
      caseId: 'C-19',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-19',
      path: ['Request'],
      completedPath: ['Request'],
      evidenceIds: ['FABRICATED-EVT-ID'], // foreign/fabricated ID
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []); // no events in dataset

    const res = evaluateCaseConformance(caseResult, dataset);
    // res.evidenceIds must be filtered to valid dataset events only
    expect(res.evidenceIds).not.toContain('FABRICATED-EVT-ID');
  });

  // 20. Input immutability
  it('20. Input immutability -> dataset and cases remain unchanged after evaluation', () => {
    const caseInput: CaseInput = {
      caseId: 'C-20',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: '',
      priority: 'Normal',
      complexity: 'Low',
      channel: 'Web',
      site: 'Main',
    };
    const caseResult = createMockCaseResult({
      caseId: 'C-20',
      path: ['Request', 'Budget review'],
      completedPath: ['Request', 'Budget review'],
      dataQuality: 'complete',
    });
    const dataset = createMockDataset([caseInput], []);

    const caseInputCopy = JSON.stringify(caseInput);
    const caseResultCopy = JSON.stringify(caseResult);
    const datasetCopy = JSON.stringify(dataset);

    evaluateConformance({ dataset, cases: [caseResult] });

    expect(JSON.stringify(caseInput)).toBe(caseInputCopy);
    expect(JSON.stringify(caseResult)).toBe(caseResultCopy);
    expect(JSON.stringify(dataset)).toBe(datasetCopy);
  });
});
