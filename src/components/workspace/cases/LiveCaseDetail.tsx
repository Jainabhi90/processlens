'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaseDetail } from '@/contracts/handoff';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { CaseDetailView } from './CaseDetailView';
import { deriveExpectedPathFromSop, fetchCaseDetailRecord } from './formatters';
import type { CaseDetailViewState } from './types';

interface LoadedCaseDetailState {
  datasetId: string;
  caseId: string;
  detail: CaseDetail | null;
  error: { code: string; message: string } | null;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === 'Aborted')
  );
}

/**
 * Connects CaseDetailView to the active W1 dataset and
 * GET /api/v1/datasets/:id/cases/:caseId, clearing stale details on switch
 * and aborting/ignoring superseded responses.
 */
export function LiveCaseDetail({ caseId }: { caseId: string }) {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const activeDataset = workspace?.activeDataset ?? null;
  const workspaceStatus = workspace?.status ?? 'unavailable';
  const selectCase = workspace?.selectCase;

  const [loaded, setLoaded] = useState<LoadedCaseDetailState | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestSeqRef = useRef(0);

  const handleRetry = useCallback(() => {
    setLoaded(null);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (workspaceStatus === 'ready' && activeDatasetId && selectCase) {
      selectCase(caseId);
    }
  }, [activeDatasetId, caseId, selectCase, workspaceStatus]);

  useEffect(() => {
    if (workspaceStatus !== 'ready' || !activeDatasetId) {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;
    const currentCaseId = caseId;
    const seq = ++requestSeqRef.current;

    fetchCaseDetailRecord(
      currentDatasetId,
      currentCaseId,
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
            caseId: currentCaseId,
            detail: result.data,
            error: null,
          });
        } else {
          setLoaded({
            datasetId: currentDatasetId,
            caseId: currentCaseId,
            detail: null,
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
          caseId: currentCaseId,
          detail: null,
          error: {
            code: 'NETWORK_ERROR',
            message:
              error instanceof Error && error.message
                ? error.message
                : 'Failed to load case detail.',
          },
        });
      });

    return () => {
      requestSeqRef.current += 1;
      controller.abort();
    };
  }, [activeDatasetId, caseId, workspaceStatus, reloadToken]);

  let viewState: CaseDetailViewState;
  const isCurrentLoaded =
    loaded !== null &&
    loaded.datasetId === activeDatasetId &&
    loaded.caseId === caseId;

  if (workspaceStatus === 'loading') {
    viewState = {
      status: 'loading',
      caseId,
      label: 'Loading workspace datasets…',
    };
  } else if (workspaceStatus === 'empty') {
    viewState = {
      status: 'unavailable',
      caseId,
      title: 'No dataset imported yet',
      description: 'Import a workbook before inspecting case details.',
    };
  } else if (workspaceStatus === 'error' || workspaceStatus === 'unavailable') {
    viewState = {
      status: 'error',
      caseId,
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
    viewState = { status: 'unavailable', caseId };
  } else if (!isCurrentLoaded) {
    viewState = {
      status: 'loading',
      caseId,
      label: `Loading case ${caseId}…`,
    };
  } else if (loaded.error) {
    viewState = {
      status: 'error',
      caseId,
      code: loaded.error.code,
      message: loaded.error.message,
      onRetry: handleRetry,
    };
  } else if (loaded.detail) {
    const { result, input, events, sop, issues } = loaded.detail;
    viewState = {
      status: 'ready',
      caseData: result,
      expectedPath: deriveExpectedPathFromSop(sop, result.route),
      caseInput: input,
      events,
      sop,
      issues,
      datasetLabel: activeDataset
        ? `${activeDataset.name} (${activeDataset.scenario})`
        : activeDatasetId,
    };
  } else {
    viewState = { status: 'unavailable', caseId };
  }

  return <CaseDetailView state={viewState} />;
}
