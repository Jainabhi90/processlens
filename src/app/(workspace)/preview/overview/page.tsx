import { readFile } from 'node:fs/promises';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { OverviewDashboardView } from '@/components/workspace/overview';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Procurement overview · ProcessLens local demo',
  robots: { index: false, follow: false },
};

const count = z.number().int().nonnegative();
const minutes = z.number().nonnegative();
const snapshotSchema = z.object({
  totalCases: count,
  completedCases: count,
  incompleteCases: count,
  medianElapsedMin: minutes.nullable(),
  mandatoryGaps: count.nullable(),
  periods: z.array(z.object({
    label: z.string(),
    completedCases: count,
    incompleteCases: count,
    medianMinutes: minutes.nullable(),
    upperQuartileMinutes: minutes.nullable(),
  })).min(1),
  bottlenecks: z.array(z.object({ activity: z.string(), waitMin: minutes })),
  activity: z.array(z.object({ label: z.string(), opened: count, completed: count })),
});

export default async function OverviewPreviewPage() {
  // Server-side opt-in to an aggregate-only file outside the application.
  const snapshotPath = process.env.PROCESSLENS_LOCAL_OVERVIEW;
  if (!snapshotPath) notFound();

  const snapshot = await readFile(snapshotPath, 'utf8')
    .then((content) => snapshotSchema.parse(JSON.parse(content)))
    .catch(() => null);

  if (snapshot === null) {
    return <OverviewDashboardView state={{
      status: 'error',
      title: 'Local demo unavailable',
      message: 'The aggregate workbook snapshot could not be loaded.',
    }} />;
  }

  return (
    <OverviewDashboardView state={{
      status: 'ready',
      data: {
        ...snapshot,
        datasetLabel: 'Local workbook demo',
        leadingBottleneck: snapshot.bottlenecks[0] ?? null,
        topVariants: null,
      },
    }} />
  );
}
