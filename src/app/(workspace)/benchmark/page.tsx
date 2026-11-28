'use client';

import { useEffect, useState } from 'react';
import {
  BenchmarkWorkspaceView,
  type BenchmarkResultsState,
} from '@/components/workspace/benchmark';
import { WORKSPACE_SCENARIO_OPTIONS } from '@/components/workspace/imports';
import {
  notifyDatasetImported,
  useOptionalWorkspaceDataset,
} from '@/components/workspace/navigation';
import type { CasePage, CaseResult } from '@/contracts';

export default function BenchmarkPage() {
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

    fetch(`/api/v1/datasets/${activeDatasetId}/cases?pageSize=100`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Benchmark cases API returned HTTP ${res.status}`);
        }
        return res.json() as Promise<{ data?: CasePage }>;
      })
      .then((body) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          rows: body.data?.rows ?? [],
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          rows: null,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to load benchmark cases.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus]);

  const handleExport = async (format: 'csv' | 'json') => {
    if (!activeDatasetId) return;
    try {
      const res = await fetch(
        `/api/v1/datasets/${activeDatasetId}/export?format=${format}`,
      );
      if (!res.ok) {
        throw new Error(`Export failed with HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDatasetId}-benchmark.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Benchmark export failed:', err);
    }
  };

  const handleBenchmarkImport = async ({
    scenario,
    file,
  }: {
    scenario: string;
    file: File;
  }) => {
    try {
      const formData = new FormData();
      formData.append('scenario', scenario);
      formData.append('file', file);

      const res = await fetch('/api/v1/datasets', {
        method: 'POST',
        body: formData,
      });

      const json = await res.json();
      if (res.status === 201 && json.data) {
        const datasetId = json.meta?.datasetId || json.data.datasetId;
        if (datasetId) {
          notifyDatasetImported(datasetId);
          workspace?.selectDataset(datasetId);
        }
      }
    } catch (err) {
      console.error('Benchmark import failed:', err);
    }
  };

  if (workspaceStatus === 'unavailable') {
    return (
      <BenchmarkWorkspaceView
        state={{
          status: 'error',
          code: 'SERVICE_UNAVAILABLE',
          message: 'Dataset service is unavailable.',
        }}
        scenarioOptions={WORKSPACE_SCENARIO_OPTIONS}
        importReady={false}
        exportReady={false}
      />
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return (
      <BenchmarkWorkspaceView
        state={{ status: 'empty' }}
        scenarioOptions={WORKSPACE_SCENARIO_OPTIONS}
        importReady
        exportReady={false}
        onSubmit={handleBenchmarkImport}
      />
    );
  }

  let resultState: BenchmarkResultsState;
  if (loadedState.datasetId !== activeDatasetId) {
    resultState = { status: 'loading', label: 'Loading benchmark cases…' };
  } else if (loadedState.error) {
    resultState = {
      status: 'error',
      code: 'FETCH_ERROR',
      message: loadedState.error,
    };
  } else if (!loadedState.rows || loadedState.rows.length === 0) {
    resultState = { status: 'empty' };
  } else {
    resultState = { status: 'ready', rows: loadedState.rows };
  }

  return (
    <BenchmarkWorkspaceView
      state={resultState}
      dataset={{
        datasetId: activeDatasetId,
        label: activeDataset?.name || activeDatasetId,
      }}
      scenarioOptions={WORKSPACE_SCENARIO_OPTIONS}
      importReady
      exportReady={resultState.status === 'ready'}
      onExportCsv={() => handleExport('csv')}
      onExportJson={() => handleExport('json')}
      onSubmit={handleBenchmarkImport}
      getCaseHref={(caseId) => `/cases/${encodeURIComponent(caseId)}`}
    />
  );
}
