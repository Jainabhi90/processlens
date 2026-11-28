import {
  ImportsWorkspaceView,
  type ImportValidationReportData,
} from '@/components/workspace/imports';

const PREVIEW_IMPORT_REPORT: ImportValidationReportData = {
  status: 'partial',
  fileName: 'synthetic-procurement-partial.xlsx',
  scenario: 'procurement',
  counts: {
    totalRows: 240,
    validRows: 238,
    warnings: 0,
    errors: null,
  },
  issues: [
    {
      id: 'syn-iss-1',
      sheet: 'Events',
      row: 14,
      severity: 'warning',
      code: 'PARTIAL_ACTIVITY_GAP',
      reason:
        'Synthetic row-level gap on an otherwise usable partial import; row 14 flagged for review without rejecting the workbook.',
    },
    {
      id: 'syn-iss-2',
      sheet: 'Cases',
      row: null,
      severity: 'warning',
      code: 'UNKNOWN_ROW_REF',
      reason:
        'Synthetic sheet-level warning with unknown row reference to verify wrapping and Unknown row rendering at 375px.',
    },
  ],
};

export default function ImportsPreviewPage() {
  return <ImportsWorkspaceView report={PREVIEW_IMPORT_REPORT} />;
}
