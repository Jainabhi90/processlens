import {
  ComplianceView,
  type CompliancePreparedData,
} from '@/components/workspace/compliance';

const PREVIEW_COMPLIANCE_DATA: CompliancePreparedData = {
  datasetLabel: 'Synthetic preview (local verification)',
  totalFindings: 4,
  totalCasesDenominator: 120,
  categories: {
    mandatory_gaps: { count: 2, denominator: 120 },
    unauthorized_routes: { count: 0, denominator: 120 },
    review_rework: { count: 1, denominator: 120 },
    incomplete_cases: { count: 1, denominator: 120 },
    evidence_gaps: { count: null, denominator: null },
  },
  findings: [
    {
      id: 'SYN-F-1',
      caseId: 'SYN-MULTI-1',
      category: 'mandatory_gaps',
      code: 'MANDATORY_STEP_OMITTED',
      message:
        'Mandatory Security Sign-off activity was not recorded prior to Purchase Order Issuance.',
      findingStatus: 'final',
      evidenceCompleteness: 'complete',
      flags: ['MANDATORY_GAP', 'BYPASSED_APPROVAL', 'HIGH_VALUE'],
      evidenceIds: ['SYN-E101', 'SYN-E102'],
      limitations: [],
    },
    {
      id: 'SYN-F-2',
      caseId: 'SYN-MULTI-1',
      category: 'review_rework',
      code: 'REPEATED_REVIEW_CYCLE',
      message:
        'Vendor Compliance Review executed twice on the same case record.',
      findingStatus: 'final',
      evidenceCompleteness: 'complete',
      flags: ['REWORK_LOOP', 'MULTIPLE_FLAGS'],
      evidenceIds: ['SYN-E103', 'SYN-E104'],
      limitations: [],
    },
    {
      id: 'SYN-F-3',
      caseId: 'SYN-INC-2',
      category: 'incomplete_cases',
      code: 'CASE_IN_PROGRESS',
      message:
        'Case has not reached a terminal completion event; final conformance status remains pending.',
      findingStatus: 'pending',
      evidenceCompleteness: 'partial',
      flags: ['INCOMPLETE_CASE', 'PENDING_COMPLETION'],
      evidenceIds: ['SYN-E201'],
      limitations: [
        'Completion timestamp is absent because the case is still open.',
      ],
    },
    {
      id: 'SYN-F-4',
      caseId: 'SYN-EV-3',
      category: 'evidence_gaps',
      code: 'MISSING_EVENT_EVIDENCE',
      message:
        'Step transition recorded without linked source event identifiers.',
      findingStatus: 'final',
      evidenceCompleteness: 'partial',
      flags: ['MISSING_EVIDENCE'],
      evidenceIds: [],
      limitations: ['Source event IDs were null in the prepared record.'],
    },
  ],
};

export default function CompliancePreviewPage() {
  return (
    <ComplianceView
      state={{ status: 'ready', data: PREVIEW_COMPLIANCE_DATA }}
    />
  );
}
