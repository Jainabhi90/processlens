import type { CaseInput, CaseResult, ConformanceResult, Event, SOPStep } from '../../../../src/contracts';

/**
 * Canonical test fixtures for AG-02 historical risk, replay, simulation, and optimization acceptance tests.
 * Models: C07, C08, C09, C12, C13, C14, C15, C16, C17.
 */

export const canonicalCaseInput: CaseInput = {
  caseId: 'CASE-01',
  openedAtMs: 0,
  status: 'Completed',
  routeAuthorization: 'Standard',
  priority: 'High',
  complexity: 'Low',
  channel: 'Web',
  site: 'Site-A',
};

export function makeEvent(
  eventId: string,
  lifecycle: 'Start' | 'Complete',
  tsMs: number,
  activity: string,
  caseId: string = 'CASE-01'
): Event {
  return {
    eventId,
    caseId,
    activity,
    lifecycle,
    tsMs,
    actorId: null,
    department: 'Operations',
    system: 'ERP',
    stepInstance: activity,
    sourceRow: 1,
  };
}

export const canonicalSOP: SOPStep[] = [
  { route: 'Standard', sequence: 1, activity: 'A', control: 'Mandatory' },
  { route: 'Standard', sequence: 2, activity: 'B', control: 'Required' },
];

export const canonicalTwoStepEvents: Event[] = [
  makeEvent('ev-a-start', 'Start', 1000, 'A'),
  makeEvent('ev-a-end', 'Complete', 2000, 'A'),
  makeEvent('ev-b-start', 'Start', 4000, 'B'),
  makeEvent('ev-b-end', 'Complete', 5000, 'B'),
];

export const canonicalCompletedCaseResult: CaseResult = {
  caseId: 'CASE-01',
  path: ['A', 'B'],
  completedPath: ['A', 'B'],
  status: 'Completed',
  route: 'Standard',
  elapsedMin: 4, // 240,000 ms
  elapsedKind: 'final',
  longestWait: null,
  flags: ['STANDARD_PATH'],
  evidenceIds: ['ev-a-start', 'ev-a-end', 'ev-b-start', 'ev-b-end'],
  dataQuality: 'complete',
  activities: [
    {
      key: '1',
      name: 'A',
      startMs: 60000,
      endMs: 120000,
      waitMin: 1,
      processMin: 1,
      startEventId: 'ev-a-start',
      endEventId: 'ev-a-end',
      flags: [],
    },
    {
      key: '2',
      name: 'B',
      startMs: 180000,
      endMs: 240000,
      waitMin: 1,
      processMin: 1,
      startEventId: 'ev-b-start',
      endEventId: 'ev-b-end',
      flags: [],
    },
  ],
};

export const canonicalConformanceResult: ConformanceResult = {
  caseId: 'CASE-01',
  route: 'Standard',
  expectedPath: ['A', 'B'],
  observedPath: ['A', 'B'],
  applicableRuleIds: [],
  flags: ['STANDARD_PATH'],
  evidenceIds: [...canonicalCompletedCaseResult.evidenceIds],
  quality: 'complete',
  verdict: 'conforming',
  findings: [],
  limitations: [],
};

export function createCohort(size: number = 5) {
  const cases: CaseResult[] = Array.from({ length: size }, (_, i) => ({
    ...canonicalCompletedCaseResult,
    caseId: `C${i}`,
    evidenceIds: [`a-s-${i}`, `a-e-${i}`, `b-s-${i}`, `b-e-${i}`],
    activities: [
      {
        ...canonicalCompletedCaseResult.activities[0],
        startEventId: `a-s-${i}`,
        endEventId: `a-e-${i}`,
      },
      {
        ...canonicalCompletedCaseResult.activities[1],
        startEventId: `b-s-${i}`,
        endEventId: `b-e-${i}`,
      },
    ],
  }));

  const inputs: CaseInput[] = cases.map((c) => ({
    ...canonicalCaseInput,
    caseId: c.caseId,
  }));

  const conformance: ConformanceResult[] = cases.map((c) => ({
    ...canonicalConformanceResult,
    caseId: c.caseId,
    evidenceIds: [...c.evidenceIds],
  }));

  return { cases, inputs, conformance, sop: canonicalSOP };
}
