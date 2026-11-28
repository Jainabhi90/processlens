'use client';

import { useEffect, useState } from 'react';
import {
  CaseListView,
} from '@/components/workspace/cases';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation';
import type { CasePage, CaseResult } from '@/contracts';

export default function CasesPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const activeDataset = workspace?.activeDataset ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    rows: readonly CaseResult[] | null;
    error: string | null;
  }>({
    datasetId: null,
    rows: null,
    error: null,
  });

  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;

    fetch(`/api/v1/datasets/${activeDatasetId}/cases?page=1&pageSize=100`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Cases API returned HTTP ${res.status}`);
        }
        return res.json() as Promise<{ data?: CasePage }>;
      })
      .then((body) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        if (!body.data?.rows) {
          setLoadedState({
            datasetId: currentDatasetId,
            rows: [],
            error: null,
          });
        } else {
          setLoadedState({
            datasetId: currentDatasetId,
            rows: body.data.rows,
            error: null,
          });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          rows: null,
          error:
            err instanceof Error ? err.message : 'Failed to load case list.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus]);

  if (workspaceStatus === 'unavailable') {
    return (
      <CaseListView
        state={{
          status: 'error',
          code: 'SERVICE_UNAVAILABLE',
          message: 'Dataset service is unavailable.',
        }}
      />
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return <CaseListView state={{ status: 'empty' }} />;
  }

  if (loadedState.datasetId !== activeDatasetId) {
    return (
      <CaseListView
        state={{
          status: 'loading',
          label: 'Loading cases…',
        }}
      />
    );
  }

  if (loadedState.error) {
    return (
      <CaseListView
        state={{
          status: 'error',
          code: 'FETCH_ERROR',
          message: loadedState.error,
        }}
      />
    );
  }

  if (!loadedState.rows || loadedState.rows.length === 0) {
    return <CaseListView state={{ status: 'empty' }} />;
  }

  return (
    <CaseListView
      state={{
        status: 'ready',
        rows: loadedState.rows,
        datasetLabel: activeDataset?.name || activeDatasetId,
      }}
      getCaseHref={(caseId) => `/cases/${encodeURIComponent(caseId)}`}
    />
  );
}
