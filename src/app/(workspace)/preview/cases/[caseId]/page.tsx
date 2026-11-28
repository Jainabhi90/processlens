import type { CaseResult } from '@/contracts';
import { syntheticSnapshot } from '@/fixtures/synthetic';
import { CaseDetailView } from '@/components/workspace/cases';

const PREVIEW_EDGE_DETAIL: CaseResult = {
  caseId: 'SYN-EDGE-2',
  path: ['Request', 'Approval', 'Purchase Order'],
  completedPath: ['Request', 'Approval'],
  activities: [
    {
      key: 'EDGE-STEP-1',
      name: 'Request',
      startMs: Date.UTC(2026, 0, 1, 4, 30),
      endMs: Date.UTC(2026, 0, 1, 4, 30),
      waitMin: 0,
      processMin: 0,
      startEventId: 'SYN-E10',
      endEventId: null,
      flags: ['ZERO_DURATION'],
    },
    {
      key: 'EDGE-STEP-2',
      name: 'Approval',
      startMs: null,
      endMs: null,
      waitMin: null,
      processMin: 12.5,
      startEventId: null,
      endEventId: 'SYN-E12',
      flags: ['MISSING_START_TIME', 'REWORK'],
    },
  ],
  status: 'In progress',
  elapsedMin: null,
  elapsedKind: 'observed',
  longestWait: {
    activity: 'Approval',
    stepKey: 'EDGE-STEP-2',
    minutes: 0,
    eventIds: [],
  },
  route: 'Express',
  flags: ['MISSING_EVENT_ID', 'SLA_WATCH'],
  evidenceIds: [],
  dataQuality: 'partial',
};

export default async function CaseDetailPreviewPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  const matched =
    caseId === 'SYN-1' ? syntheticSnapshot.cases[0] : PREVIEW_EDGE_DETAIL;

  return (
    <CaseDetailView
      casesHref="/preview/cases"
      state={{
        status: 'ready',
        caseData: matched,
        expectedPath: [
          'Request',
          'Compliance Check',
          'Approval',
          'Purchase Order',
        ],
        datasetLabel: 'Synthetic preview (local verification)',
      }}
    />
  );
}
