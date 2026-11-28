import type { CaseResult } from '@/contracts';
import { syntheticSnapshot } from '@/fixtures/synthetic';
import { BenchmarkWorkspaceView } from '@/components/workspace/benchmark';

const PREVIEW_BENCHMARK_ROWS: readonly CaseResult[] = [
  {
    caseId: 'SYN-BENCH-1',
    path: [
      'Submit Purchase Requisition',
      'Department Budget Verification',
      'Vendor Risk & Compliance Screening',
      'Legal Terms Redline Review',
      'Procurement Sourcing Evaluation',
      'Executive Steering Sign-Off',
      'Purchase Order Issuance',
      'Goods Receipt Confirmation',
      'Final Treasury Disbursement',
    ],
    completedPath: ['Submit Purchase Requisition', 'Department Budget Verification'],
    activities: [],
    status: 'In progress',
    elapsedMin: 0,
    elapsedKind: 'observed',
    longestWait: null,
    route: 'Standard',
    flags: ['ZERO_DURATION', 'UNKNOWN_LONGEST_WAIT', 'BENCHMARK_LONG_PATH'],
    evidenceIds: [],
    dataQuality: 'partial',
  },
  ...syntheticSnapshot.cases,
];

export default function BenchmarkPreviewPage() {
  return (
    <BenchmarkWorkspaceView
      dataset={{
        datasetId: 'synthetic-benchmark-preview',
        label: 'Synthetic benchmark dataset (local preview)',
      }}
      state={{
        status: 'ready',
        rows: PREVIEW_BENCHMARK_ROWS,
      }}
    />
  );
}
