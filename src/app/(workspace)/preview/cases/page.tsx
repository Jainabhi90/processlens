import type { CaseResult } from '@/contracts';
import { syntheticSnapshot } from '@/fixtures/synthetic';
import { CaseListView } from '@/components/workspace/cases';

const PREVIEW_CASE_ROWS: readonly CaseResult[] = [
  ...syntheticSnapshot.cases,
  {
    caseId: 'SYN-EDGE-2',
    path: ['Request', 'Approval', 'Purchase Order'],
    completedPath: ['Request', 'Approval'],
    activities: [],
    status: 'In progress',
    elapsedMin: 0,
    elapsedKind: 'observed',
    longestWait: null,
    route: 'Express',
    flags: ['MISSING_EVENT_ID', 'SLA_WATCH', 'REWORK_LOOP'],
    evidenceIds: [],
    dataQuality: 'partial',
  },
];

export default function CasesPreviewPage() {
  return (
    <CaseListView
      state={{
        status: 'ready',
        rows: PREVIEW_CASE_ROWS,
        datasetLabel: 'Synthetic preview (local verification)',
      }}
      getCaseHref={(caseId) => `/preview/cases/${encodeURIComponent(caseId)}`}
    />
  );
}
