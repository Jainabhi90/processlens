'use client';

import { useEffect, useState } from 'react';
import {
  ComplianceView,
  type CompliancePreparedData,
} from '@/components/workspace/compliance';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation';

export default function CompliancePage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    data: CompliancePreparedData | null;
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

    fetch(`/api/v1/datasets/${activeDatasetId}/compliance`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Compliance API returned HTTP ${res.status}`);
        }
        return res.json() as Promise<{ data?: CompliancePreparedData }>;
      })
      .then((body) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        if (!body.data) {
          setLoadedState({
            datasetId: currentDatasetId,
            data: null,
            error: 'No compliance findings available for this dataset.',
          });
        } else {
          setLoadedState({
            datasetId: currentDatasetId,
            data: body.data,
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
          data: null,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to load compliance findings.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus]);

  if (workspaceStatus === 'unavailable') {
    return (
      <ComplianceView
        state={{
          status: 'error',
          code: 'SERVICE_UNAVAILABLE',
          message: 'Dataset service is unavailable.',
        }}
      />
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return <ComplianceView state={{ status: 'empty' }} />;
  }

  if (loadedState.datasetId !== activeDatasetId) {
    return (
      <ComplianceView
        state={{
          status: 'loading',
          label: 'Loading compliance findings…',
        }}
      />
    );
  }

  if (loadedState.error) {
    return (
      <ComplianceView
        state={{
          status: 'error',
          code: 'FETCH_ERROR',
          message: loadedState.error,
        }}
      />
    );
  }

  if (!loadedState.data) {
    return <ComplianceView state={{ status: 'empty' }} />;
  }

  return (
    <ComplianceView
      state={{
        status: 'ready',
        data: loadedState.data,
      }}
      getCaseHref={(caseId) => `/cases/${encodeURIComponent(caseId)}`}
    />
  );
}
