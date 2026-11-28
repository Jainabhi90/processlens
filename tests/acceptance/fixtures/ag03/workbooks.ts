import ExcelJS from 'exceljs';
import type { Scenario } from '../../../../src/contracts';

/**
 * Expected values for the 4 official public workbooks.
 * Independently audited and verified against the ProcessLens engineering baseline.
 */
export interface OfficialWorkbookExpectation {
  scenario: Scenario;
  filename: string;
  expectedCases: number;
  expectedEvents: number;
  expectedPairs: number;
  expectedCompleted: number;
  expectedDistinctPaths: number;
  expectedMandatoryGaps: number;
  expectedApprovedAlternatives: number;
  expectedMedianElapsedMin: number;
  paymentApprovalInstanceCount?: number;
  paymentApprovalMeanWaitMin?: number;
}

export const OFFICIAL_WORKBOOK_EXPECTATIONS: readonly OfficialWorkbookExpectation[] = [
  {
    scenario: 'client-delivery',
    filename: 'PS03_1_Client_Delivery.xlsx',
    expectedCases: 125,
    expectedEvents: 2006,
    expectedPairs: 1003,
    expectedCompleted: 119,
    expectedDistinctPaths: 9,
    expectedMandatoryGaps: 16,
    expectedApprovedAlternatives: 11,
    expectedMedianElapsedMin: 1127,
  },
  {
    scenario: 'procurement',
    filename: 'PS03_2_Procure_to_Pay.xlsx',
    expectedCases: 125,
    expectedEvents: 2022,
    expectedPairs: 1011,
    expectedCompleted: 119,
    expectedDistinctPaths: 9,
    expectedMandatoryGaps: 13,
    expectedApprovedAlternatives: 13,
    expectedMedianElapsedMin: 1073,
    paymentApprovalInstanceCount: 137,
    paymentApprovalMeanWaitMin: 177.4160583941606,
  },
  {
    scenario: 'it-incident',
    filename: 'PS03_3_IT_Incident.xlsx',
    expectedCases: 125,
    expectedEvents: 1978,
    expectedPairs: 989,
    expectedCompleted: 121,
    expectedDistinctPaths: 8,
    expectedMandatoryGaps: 22,
    expectedApprovedAlternatives: 16,
    expectedMedianElapsedMin: 1060,
  },
  {
    scenario: 'onboarding',
    filename: 'PS03_4_Employee_Onboarding.xlsx',
    expectedCases: 125,
    expectedEvents: 1990,
    expectedPairs: 995,
    expectedCompleted: 119,
    expectedDistinctPaths: 9,
    expectedMandatoryGaps: 16,
    expectedApprovedAlternatives: 13,
    expectedMedianElapsedMin: 1191,
  },
] as const;

/**
 * Expected values for the independently calculated unseen workbook.
 * Scenario: 'it-incident'
 * Cases: 4 ('-123', 'ARCH-GAP', 'ARCH-ALT', 'ARCH-OPEN')
 * Events: 17 total
 */
export interface UnseenWorkbookExpectation {
  scenario: Scenario;
  datasetName: string;
  expectedCases: number;
  expectedEvents: number;
  expectedPairs: number;
  expectedCompleted: number;
  cases: {
    caseId: string;
    expectedStatus: 'Completed' | 'In progress' | 'Unknown';
    expectedElapsedMin: number | null;
    expectedElapsedKind: 'final' | 'observed' | 'unknown';
    expectedLongestWaitMin: number | null;
    expectedLongestWaitActivity: string | null;
    expectedLongestWaitStep: string | null;
    expectedFlags: string[];
    excludedFlags: string[];
    expectedEventCount: number;
    expectedActivityCount: number;
  }[];
}

export const UNSEEN_WORKBOOK_EXPECTATION: UnseenWorkbookExpectation = {
  scenario: 'it-incident',
  datasetName: 'Independently Calculated Unseen Intake',
  expectedCases: 4,
  expectedEvents: 17,
  expectedPairs: 8,
  expectedCompleted: 3,
  cases: [
    {
      caseId: '-123',
      expectedStatus: 'Completed',
      expectedElapsedMin: 90,
      expectedElapsedKind: 'final',
      expectedLongestWaitMin: 30, // wait before Seal archive: 70 - 40 = 30 min
      expectedLongestWaitActivity: 'Seal archive',
      expectedLongestWaitStep: '3',
      expectedFlags: ['STANDARD_PATH'],
      excludedFlags: ['MISSING_MANDATORY', 'UNAUTHORIZED_ALTERNATIVE'],
      expectedEventCount: 6,
      expectedActivityCount: 3,
    },
    {
      caseId: 'ARCH-GAP',
      expectedStatus: 'Completed',
      expectedElapsedMin: 40,
      expectedElapsedKind: 'final',
      expectedLongestWaitMin: 15, // wait before Scan archive: 30 - 15 = 15 min
      expectedLongestWaitActivity: 'Scan archive',
      expectedLongestWaitStep: '2',
      expectedFlags: ['MISSING_MANDATORY'],
      excludedFlags: ['STANDARD_PATH'],
      expectedEventCount: 4,
      expectedActivityCount: 2,
    },
    {
      caseId: 'ARCH-ALT',
      expectedStatus: 'Completed',
      expectedElapsedMin: 35,
      expectedElapsedKind: 'final',
      expectedLongestWaitMin: 5,
      expectedLongestWaitActivity: 'Acquire archive',
      expectedLongestWaitStep: '1',
      expectedFlags: ['APPROVED_ALTERNATIVE'],
      excludedFlags: ['STANDARD_PATH', 'UNAUTHORIZED_ALTERNATIVE'],
      expectedEventCount: 6,
      expectedActivityCount: 3,
    },
    {
      caseId: 'ARCH-OPEN',
      expectedStatus: 'In progress',
      expectedElapsedMin: null,
      expectedElapsedKind: 'unknown',
      expectedLongestWaitMin: 5,
      expectedLongestWaitActivity: 'Acquire archive',
      expectedLongestWaitStep: '1',
      expectedFlags: ['INCOMPLETE'],
      excludedFlags: ['MISSING_MANDATORY'],
      expectedEventCount: 1,
      expectedActivityCount: 1,
    },
  ],
};

/**
 * Builds the independent unseen workbook bytes.
 * Structure adheres strictly to PRD chapters 07-12:
 * Sheets: Employees, Cases, SOP, Policies, Event_Log
 */
export async function buildUnseenWorkbookFixture(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const addSheet = (name: string, rows: unknown[][]) => {
    const ws = wb.addWorksheet(name);
    rows.forEach((r) => ws.addRow(r));
  };

  addSheet('Employees', [
    ['actor_id', 'department', 'role', 'site'],
    ['Archivist', 'Archive', 'Specialist', 'Oslo'],
  ]);

  addSheet('Cases', [
    ['case_id', 'priority', 'complexity', 'opened_at', 'status', 'route_authorization', 'channel', 'site'],
    ['-123', 'High', 'Low', '2026-02-03T09:00:00Z', 'Completed', 'Standard', 'Courier', 'Oslo'],
    ['ARCH-GAP', 'High', 'Low', '2026-02-03T09:00:00Z', 'Completed', 'Standard', 'Courier', 'Oslo'],
    ['ARCH-ALT', 'Low', 'High', '2026-02-03T09:00:00Z', 'Completed', 'Approved', 'Drone', 'Bern'],
    ['ARCH-OPEN', 'Low', 'Low', '2026-02-03T09:00:00Z', 'In progress', 'Standard', 'Courier', 'Oslo'],
  ]);

  addSheet('SOP', [
    ['route', 'sequence', 'activity', 'control'],
    ['Standard', 1, 'Acquire archive', 'Mandatory'],
    ['Standard', 2, 'Scan archive', 'Required'],
    ['Standard', 3, 'Seal archive', 'Mandatory'],
    ['Alternative', 1, 'Acquire archive', 'Mandatory'],
    ['Alternative', 2, 'Optical capture', 'Required'],
    ['Alternative', 3, 'Seal archive', 'Mandatory'],
  ]);

  addSheet('Policies', [
    ['rule', 'description'],
    ['P1', 'Pair Start and Complete by case_id and step_instance; sort by timestamp.'],
    ['P2', 'Wait = start minus prior completion; first wait uses opened_at.'],
    ['P3', 'Alternative route requires route_authorization=Approved.'],
    ['P4', 'Incomplete cases are not completed violations.'],
    ['P5', 'Repeat approval or rework requires investigation, not automatic violation.'],
  ]);

  const rows: unknown[][] = [
    ['event_id', 'case_id', 'activity', 'lifecycle', 'timestamp', 'actor_id', 'department', 'system', 'step_instance'],
  ];

  const epoch = Date.parse('2026-02-03T09:00:00Z');
  const add = (id: string, activity: string, step: number, start: number, end: number | null) => {
    for (const [kind, minutes] of [
      ['Start', start],
      ['Complete', end],
    ] as const) {
      if (minutes !== null) {
        rows.push([
          `${id}-${step}-${kind}`,
          id,
          activity,
          kind,
          new Date(epoch + minutes * 60000).toISOString(),
          'Archivist',
          'Archive',
          'Vault',
          String(step),
        ]);
      }
    }
  };

  add('-123', 'Acquire archive', 1, 5, 15);
  add('-123', 'Scan archive', 2, 30, 40);
  add('-123', 'Seal archive', 3, 70, 90);

  add('ARCH-GAP', 'Acquire archive', 1, 5, 15);
  add('ARCH-GAP', 'Scan archive', 2, 30, 40);

  add('ARCH-ALT', 'Acquire archive', 1, 5, 15);
  add('ARCH-ALT', 'Optical capture', 2, 20, 25);
  add('ARCH-ALT', 'Seal archive', 3, 30, 35);

  add('ARCH-OPEN', 'Acquire archive', 1, 5, null);

  // Reverse event rows to guarantee pairing comes strictly from evidence, not input row sequence
  addSheet('Event_Log', [rows[0], ...rows.slice(1).reverse()]);

  return new Uint8Array(await wb.xlsx.writeBuffer());
}
