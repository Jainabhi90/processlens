import {
  OverviewDashboardView,
  type OverviewMetricsData,
} from '@/components/workspace/overview';

const PREVIEW_OVERVIEW_DATA: OverviewMetricsData = {
  datasetLabel: 'Synthetic preview (local verification)',
  totalCases: 1240,
  completedCases: 1185,
  incompleteCases: 55,
  mandatoryGaps: 0,
  medianElapsedMin: null,
  leadingBottleneck: {
    activity: 'Procurement Sourcing & Vendor Compliance Screening Review',
    waitMin: 142.5,
    detail: 'Step P-04 (synthetic fixture)',
  },
  topVariants: [
    {
      id: 'syn-var-1',
      label: null,
      steps: [
        'Submit Purchase Requisition',
        'Department Manager Budget Approval',
        'Legal & Vendor Compliance Verification',
        'Procurement Sourcing & Competitive Bid Evaluation',
        'Finance Controller Sign-Off',
        'Purchase Order Issuance',
        'Goods Receipt & Quality Inspection',
        'Three-Way Invoice Reconciliation',
        'Final Treasury Disbursement',
      ],
      caseCount: 642,
      sharePct: 51.8,
      medianElapsedMin: 215,
    },
    {
      id: 'syn-var-2',
      label: 'Express Intake → Automated Policy Check → Direct Approval → Close',
      caseCount: 318,
      sharePct: null,
      medianElapsedMin: 0,
    },
  ],
};

export default function OverviewPreviewPage() {
  return (
    <OverviewDashboardView
      state={{ status: 'ready', data: PREVIEW_OVERVIEW_DATA }}
    />
  );
}
