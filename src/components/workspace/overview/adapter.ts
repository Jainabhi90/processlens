import type { DatasetMetadata } from '@/contracts';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { DiscoverySummary } from '@/intelligence/discovery';
import type {
  OverviewBottleneckSummary,
  OverviewMetricsData,
  OverviewVariantSummary,
} from './types';

export function mapToOverviewMetrics(
  metadata: DatasetMetadata,
  analytics?: ProcessAnalyticsSummary | null,
  discovery?: DiscoverySummary | null,
  mandatoryGapsCount?: number | null,
): OverviewMetricsData {
  const medianMinutes =
    analytics?.elapsed?.finalElapsed?.median ??
    analytics?.elapsed?.observedElapsed?.median ??
    null;

  const leading = analytics?.rankings?.byAverageWait?.[0];
  const leadingBottleneck: OverviewBottleneckSummary | null = leading
    ? {
        activity: leading.activity,
        waitMin: Math.round(leading.meanWait * 100) / 100,
        detail: `Mean wait across ${leading.sampleCount} instances`,
      }
    : null;

  const topVariants: OverviewVariantSummary[] = (discovery?.variants || [])
    .slice(0, 5)
    .map((v, idx) => ({
      id: `var-${idx}`,
      label: v.path.join(' → '),
      steps: v.path,
      caseCount: v.caseCount,
      sharePct: v.percentage,
      medianElapsedMin: null,
    }));

  return {
    datasetLabel: metadata.name || metadata.datasetId,
    totalCases: metadata.counts.cases,
    completedCases: metadata.counts.completed,
    incompleteCases: metadata.counts.inProgress,
    mandatoryGaps: mandatoryGapsCount ?? 0,
    medianElapsedMin: medianMinutes,
    leadingBottleneck,
    topVariants,
  };
}
