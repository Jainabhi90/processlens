'use client';

import { use, useEffect, useState } from 'react';
import {
  CaseDetailView,
} from '@/components/workspace/cases';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation';
import type { CaseDetail } from '@/contracts';

function decodeCaseId(rawCaseId: string): string {
  try {
    return decodeURIComponent(rawCaseId);
  } catch {
    return rawCaseId;
  }
}

export default function CaseDetailPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const resolvedParams = use(params);
  const caseId = decodeCaseId(resolvedParams.caseId);

  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const activeDataset = workspace?.activeDataset ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    caseId: string | null;
    detail: CaseDetail | null;
    error: { code?: string; message: string } | null;
  }>({
    datasetId: null,
    caseId: null,
    detail: null,
    error: null,
  });

  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready' || !caseId) {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;
    const currentCaseId = caseId;

    fetch(
      `/api/v1/datasets/${activeDatasetId}/cases/${encodeURIComponent(caseId)}`,
      { signal: controller.signal },
    )
      .then(async (res) => {
        if (res.status === 404) {
          throw {
            code: 'CASE_NOT_FOUND',
            message: `Case "${caseId}" was not found in dataset "${activeDatasetId}".`,
          };
        }
        if (!res.ok) {
          throw {
            code: `HTTP_${res.status}`,
            message: `Case detail API returned HTTP ${res.status}`,
          };
        }
        return res.json() as Promise<{ data?: CaseDetail }>;
      })
      .then((body) => {
        if (
          controller.signal.aborted ||
          currentDatasetId !== activeDatasetId ||
          currentCaseId !== caseId
        ) {
          return;
        }
        if (!body.data) {
          setLoadedState({
            datasetId: currentDatasetId,
            caseId: currentCaseId,
            detail: null,
            error: {
              code: 'EMPTY_DETAIL',
              message: 'No case details returned.',
            },
          });
        } else {
          setLoadedState({
            datasetId: currentDatasetId,
            caseId: currentCaseId,
            detail: body.data,
            error: null,
          });
        }
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          currentDatasetId !== activeDatasetId ||
          currentCaseId !== caseId
        ) {
          return;
        }
        const errorObj =
          typeof err === 'object' && err !== null && 'message' in err
            ? (err as { code?: string; message: string })
            : { message: 'Failed to load case detail.' };
        setLoadedState({
          datasetId: currentDatasetId,
          caseId: currentCaseId,
          detail: null,
          error: errorObj,
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, caseId]);

  if (workspaceStatus === 'unavailable' || !activeDatasetId) {
    return (
      <CaseDetailView
        state={{
          status: 'unavailable',
          caseId,
          title: 'Case unavailable',
          description:
            'Select an active dataset from the header to view case details.',
        }}
      />
    );
  }

  if (
    loadedState.datasetId !== activeDatasetId ||
    loadedState.caseId !== caseId
  ) {
    return (
      <CaseDetailView
        state={{
          status: 'loading',
          caseId,
          label: `Loading case ${caseId}…`,
        }}
      />
    );
  }

  if (loadedState.error) {
    return (
      <CaseDetailView
        state={{
          status: 'error',
          caseId,
          code: loadedState.error.code,
          message: loadedState.error.message,
        }}
      />
    );
  }

  if (!loadedState.detail) {
    return (
      <CaseDetailView
        state={{
          status: 'unavailable',
          caseId,
        }}
      />
    );
  }

  const { result, conformance } = loadedState.detail;

  return (
    <CaseDetailView
      state={{
        status: 'ready',
        caseData: result,
        expectedPath: conformance?.expectedPath,
        datasetLabel: activeDataset?.name || activeDatasetId,
      }}
      casesHref="/cases"
    />
  );
}
