import { Suspense } from 'react';
import { CaseListView, LiveCaseList } from '@/components/workspace/cases';

export default function CasesPage() {
  return (
    <Suspense fallback={<CaseListView state={{ status: 'loading' }} />}>
      <LiveCaseList />
    </Suspense>
  );
}
