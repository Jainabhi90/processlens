'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaseResult } from '@/contracts';
import { fetchCaseListPage, getDatasetScopedCaseHref } from '../cases';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
  uploadWorkbookToApi,
  type ImportValidationReportData,
} from '../imports';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { BenchmarkWorkspaceView } from './BenchmarkWorkspaceView';
import { downloadBenchmarkExport } from './formatters';
import type { BenchmarkResultsState } from './types';

interface LoadedBenchmarkState {
  datasetId: string;
  rows: readonly CaseResult[] | null;
  error: { code: string; message: string } | null;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === 'Aborted')
  );
}

/**
 * Connects BenchmarkWorkspaceView to W1 active dataset, W2 real workbook
 * import, W4 case list API, and canonical CSV/JSON export.
 */
export function LiveBenchmarkLab() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const activeDataset = workspace?.activeDataset ?? null;
  const workspaceStatus = workspace?.status ?? 'empty';

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [importReport, setImportReport] =
    useState<ImportValidationReportData | null>(null);
  const [loaded, setLoaded] = useState<LoadedBenchmarkState | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const submittingRef = useRef(false);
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

    fetchCaseListPage(
      currentDatasetId,
      { page: 1, pageSize: 25 },
      fetch,
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) {
          return;
        }
        if (result.ok) {
          setLoaded({
            datasetId: currentDatasetId,
            rows: result.data.rows,
            error: null,
          });
        } else {
          setLoaded({
            datasetId: currentDatasetId,
            rows: null,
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
          rows: null,
          error: {
            code: 'NETWORK_ERROR',
            message:
              error instanceof Error && error.message
                ? error.message
                : 'Failed to load benchmark cases.',
          },
        });
      });

    return () => {
      requestSeqRef.current += 1;
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, reloadToken]);

  const handleImportSubmit = useCallback(
    async (payload: { scenario: string; file: File }) => {
      if (submittingRef.current) {
        return;
      }
      submittingRef.current = true;
      setIsSubmitting(true);
      setExportError(null);

      try {
        const outcome = await uploadWorkbookToApi(payload, fetch);
        if (outcome.kind === 'accepted') {
          setImportReport(outcome.report);
          if (workspace) {
            await workspace.refreshDatasets(
              outcome.report.datasetId ?? undefined,
            );
          }
        } else if (outcome.kind === 'rejected') {
          setImportReport(outcome.report);
        } else {
          setImportReport(null);
          setExportError(`${outcome.code}: ${outcome.message}`);
        }
      } catch {
        setExportError('Workbook upload failed.');
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [workspace],
  );

  const handleExport = useCallback(
    async (format: 'csv' | 'json') => {
      if (!activeDatasetId) {
        return;
      }
      setExportError(null);
      try {
        await downloadBenchmarkExport(activeDatasetId, format);
      } catch (error) {
        setExportError(
          error instanceof Error && error.message
            ? error.message
            : 'Export failed.',
        );
      }
    },
    [activeDatasetId],
  );

  const getCaseHref = useCallback(
    (caseId: string) => getDatasetScopedCaseHref(caseId, activeDatasetId),
    [activeDatasetId],
  );

  let resultsState: BenchmarkResultsState;
  const isCurrentLoaded =
    loaded !== null && loaded.datasetId === activeDatasetId;

  if (workspaceStatus === 'loading') {
    resultsState = {
      status: 'loading',
      label: 'Loading workspace datasets…',
    };
  } else if (workspaceStatus === 'empty') {
    resultsState = {
      status: 'empty',
      description:
        'Upload a compatible .xlsx workbook above or select an existing dataset to inspect benchmark traces and export CSV/JSON.',
    };
  } else if (workspaceStatus === 'error' || workspaceStatus === 'unavailable') {
    resultsState = {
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
    resultsState = { status: 'empty' };
  } else if (exportError) {
    resultsState = {
      status: 'error',
      code: 'BENCHMARK_ERROR',
      message: exportError,
      onRetry: handleRetry,
    };
  } else if (!isCurrentLoaded) {
    resultsState = {
      status: 'loading',
      label: 'Loading benchmark results…',
    };
  } else if (loaded.error) {
    resultsState = {
      status: 'error',
      code: loaded.error.code,
      message: loaded.error.message,
      onRetry: handleRetry,
    };
  } else if (loaded.rows) {
    resultsState = {
      status: 'ready',
      rows: loaded.rows,
    };
  } else {
    resultsState = { status: 'empty' };
  }

  return (
    <BenchmarkWorkspaceView
      state={resultsState}
      dataset={
        activeDataset
          ? { datasetId: activeDataset.datasetId, label: activeDataset.name }
          : null
      }
      scenarioOptions={DEFAULT_IMPORT_SCENARIO_OPTIONS}
      defaultScenario={activeDataset?.scenario}
      maxUploadBytes={DEFAULT_MAX_UPLOAD_BYTES}
      importReady
      isSubmitting={isSubmitting}
      exportReady={workspaceStatus === 'ready' && activeDatasetId !== null}
      onImportSubmit={handleImportSubmit}
      importReport={importReport}
      onExportCsv={() => void handleExport('csv')}
      onExportJson={() => void handleExport('json')}
      getCaseHref={getCaseHref}
    />
  );
}
