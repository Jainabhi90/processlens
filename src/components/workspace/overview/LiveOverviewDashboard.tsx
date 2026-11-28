'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { OverviewDashboardView } from './OverviewDashboardView';
import { fetchOverviewData } from './formatters';
import type { OverviewMetricsData, OverviewViewState } from './types';

interface LoadedOverviewState {
  datasetId: string;
  data: OverviewMetricsData | null;
  error: { code: string; message: string } | null;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === 'Aborted')
  );
}

/**
 * Connects OverviewDashboardView to the active W1 dataset and canonical
 * metadata/analytics APIs, clearing stale results on switch and aborting/ignoring
 * superseded responses.
 */
export function LiveOverviewDashboard() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'empty';

  const [loaded, setLoaded] = useState<LoadedOverviewState | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestSeqRef = useRef(0);

  const handleRetry = useCallback(() => {
    setLoaded(null);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (workspaceStatus !== 'ready' || !activeDatasetId) {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;
    const seq = ++requestSeqRef.current;

    fetchOverviewData(currentDatasetId, fetch, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) {
          return;
        }
        if (result.ok) {
          setLoaded({
            datasetId: currentDatasetId,
            data: result.data,
            error: null,
          });
        } else {
          setLoaded({
            datasetId: currentDatasetId,
            data: null,
            error: { code: result.code, message: result.message },
          });
        }
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          seq !== requestSeqRef.current ||
          isAbortError(error)
        ) {
          return;
        }
        setLoaded({
          datasetId: currentDatasetId,
          data: null,
          error: {
            code: 'NETWORK_ERROR',
            message:
              error instanceof Error && error.message
                ? error.message
                : 'Failed to load overview metrics.',
          },
        });
      });

    return () => {
      requestSeqRef.current += 1;
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, reloadToken]);

  let viewState: OverviewViewState;

  if (workspaceStatus === 'loading') {
    viewState = {
      status: 'loading',
      label: 'Loading workspace datasets…',
    };
  } else if (workspaceStatus === 'empty') {
    viewState = { status: 'empty' };
  } else if (workspaceStatus === 'error' || workspaceStatus === 'unavailable') {
    viewState = {
      status: 'error',
      code: 'DATASET_LIST_UNAVAILABLE',
      message:
        workspace?.statusMessage ??
        'Workspace dataset list is currently unavailable.',
      onRetry: workspace?.refreshDatasets
        ? () => {
            void workspace.refreshDatasets();
          }
        : undefined,
    };
  } else if (!activeDatasetId) {
    viewState = { status: 'empty' };
  } else if (!loaded || loaded.datasetId !== activeDatasetId) {
    // Immediately clear stale results from a previous dataset while loading the new one.
    viewState = {
      status: 'loading',
      label: 'Loading overview metrics…',
    };
  } else if (loaded.error) {
    viewState = {
      status: 'error',
      code: loaded.error.code,
      message: loaded.error.message,
      onRetry: handleRetry,
    };
  } else if (loaded.data) {
    viewState = {
      status: 'ready',
      data: loaded.data,
    };
  } else {
    viewState = { status: 'empty' };
  }

  return <OverviewDashboardView state={viewState} />;
}
