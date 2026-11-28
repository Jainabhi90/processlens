'use client';

import { useEffect, useState } from 'react';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation';
import {
  OverviewDashboardView,
  mapToOverviewMetrics,
  type OverviewMetricsData,
} from '@/components/workspace/overview';
import type { DatasetMetadata } from '@/contracts';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { DiscoverySummary } from '@/intelligence/discovery';
import type { CompliancePreparedData } from '@/components/workspace/compliance';

export default function Home() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    data: OverviewMetricsData | null;
    error: string | null;
  }>({
    datasetId: null,
    data: null,
    error: null,
  });

  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;

    Promise.all([
      fetch(`/api/v1/datasets/${activeDatasetId}`, { signal: controller.signal }),
      fetch(`/api/v1/datasets/${activeDatasetId}/analytics`, { signal: controller.signal }),
      fetch(`/api/v1/datasets/${activeDatasetId}/process`, { signal: controller.signal }),
      fetch(`/api/v1/datasets/${activeDatasetId}/compliance`, { signal: controller.signal }),
    ])
      .then(async ([metaRes, analyticsRes, processRes, complianceRes]) => {
        if (!metaRes.ok) {
          throw new Error(`Dataset API returned HTTP ${metaRes.status}`);
        }
        const metaJson = (await metaRes.json()) as { data?: DatasetMetadata };
        const metadata = metaJson.data;
        if (!metadata) {
          throw new Error('Dataset metadata not found.');
        }

        const analyticsJson = analyticsRes.ok
          ? ((await analyticsRes.json()) as { data?: ProcessAnalyticsSummary })
          : { data: null };
        const processJson = processRes.ok
          ? ((await processRes.json()) as { data?: DiscoverySummary })
          : { data: null };
        const complianceJson = complianceRes.ok
          ? ((await complianceRes.json()) as { data?: CompliancePreparedData })
          : { data: null };

        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }

        const mandatoryGaps =
          complianceJson.data?.categories?.mandatory_gaps?.count ?? 0;
        const metrics = mapToOverviewMetrics(
          metadata,
          analyticsJson.data,
          processJson.data,
          mandatoryGaps,
        );

        setLoadedState({
          datasetId: currentDatasetId,
          data: metrics,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          data: null,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to load dataset overview.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus]);

  if (workspaceStatus === 'unavailable') {
    return (
      <OverviewDashboardView
        state={{
          status: 'error',
          code: 'SERVICE_UNAVAILABLE',
          message: 'Dataset service is unavailable.',
        }}
      />
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return <OverviewDashboardView state={{ status: 'empty' }} />;
  }

  if (loadedState.datasetId !== activeDatasetId) {
    return (
      <OverviewDashboardView
        state={{
          status: 'loading',
          label: 'Loading dataset overview…',
        }}
      />
    );
  }

  if (loadedState.error) {
    return (
      <OverviewDashboardView
        state={{
          status: 'error',
          code: 'FETCH_ERROR',
          message: loadedState.error,
        }}
      />
    );
  }

  if (!loadedState.data) {
    return <OverviewDashboardView state={{ status: 'empty' }} />;
  }

  return (
    <OverviewDashboardView
      state={{
        status: 'ready',
        data: loadedState.data,
      }}
    />
  );
}
