import { CaseDetailView } from '@/components/workspace/cases';

function decodeCaseId(rawCaseId: string): string {
  try {
    return decodeURIComponent(rawCaseId);
  } catch {
    return rawCaseId;
  }
}

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  return (
    <CaseDetailView
      state={{
        status: 'unavailable',
        caseId: decodeCaseId(caseId),
      }}
    />
  );
}
