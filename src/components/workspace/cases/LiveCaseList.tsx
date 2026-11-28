'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { CasePage } from '@/contracts/handoff';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { CaseListView } from './CaseListView';
import {
  DEFAULT_CASE_PAGE_SIZE,
  buildCaseListSearchParams,
  clampCasePageSize,
  fetchCaseListPage,
  getDatasetScopedCaseHref,
  parseCaseListSearchParams,
} from './formatters';
import type { CaseListQuery, CaseListViewState } from './types';

interface LoadedCasePageState {
  datasetId: string;
  queryKey: string;
  pageData: CasePage | null;
  error: { code: string; message: string } | null;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === 'Aborted')
  );
}

/**
 * Connects CaseListView to the active W1 dataset and GET /api/v1/datasets/:id/cases,
 * supporting server pagination, URL-synced filters, and stale-request cancellation.
 */
export function LiveCaseList() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const activeDataset = workspace?.activeDataset ?? null;
  const workspaceStatus = workspace?.status ?? 'empty';

  const router = useRouter();
  const pathname = usePathname() || '/cases';
  const searchParams = useSearchParams();

  const query = useMemo<CaseListQuery>(
    () => parseCaseListSearchParams(searchParams),
    [searchParams],
  );
  const queryKey = useMemo(
    () => buildCaseListSearchParams(query).toString(),
    [query],
  );

  const [loaded, setLoaded] = useState<LoadedCasePageState | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const prevDatasetIdRef = useRef<string | null>(activeDatasetId);
  const requestSeqRef = useRef(0);

  const replaceQuery = useCallback(
    (nextQuery: CaseListQuery) => {
      const nextParams = buildCaseListSearchParams(nextQuery).toString();
      router.replace(`${pathname}?${nextParams}`, { scroll: false });
    },
    [pathname, router],
  );

  // Reset pagination to page 1 when the active dataset switches.
  useEffect(() => {
    if (
      prevDatasetIdRef.current !== null &&
      activeDatasetId !== null &&
      prevDatasetIdRef.current !== activeDatasetId &&
      query.page !== 1
    ) {
      replaceQuery({ ...query, page: 1 });
    }
    prevDatasetIdRef.current = activeDatasetId;
  }, [activeDatasetId, query, replaceQuery]);

  const handleQueryChange = useCallback(
    (patch: Partial<CaseListQuery>) => {
      replaceQuery({
        ...query,
        ...patch,
        page: 1,
        pageSize: clampCasePageSize(patch.pageSize ?? query.pageSize),
      });
    },
    [query, replaceQuery],
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      replaceQuery({
        ...query,
        page: Math.max(1, Math.trunc(nextPage)),
      });
    },
    [query, replaceQuery],
  );

  const handleResetFilters = useCallback(() => {
    replaceQuery({
      page: 1,
      pageSize: DEFAULT_CASE_PAGE_SIZE,
    });
  }, [replaceQuery]);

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
    const currentQueryKey = queryKey;
    const seq = ++requestSeqRef.current;

    fetchCaseListPage(currentDatasetId, query, fetch, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) {
          return;
        }
        if (result.ok) {
          setLoaded({
            datasetId: currentDatasetId,
            queryKey: currentQueryKey,
            pageData: result.data,
            error: null,
          });
        } else {
          setLoaded({
            datasetId: currentDatasetId,
            queryKey: currentQueryKey,
            pageData: null,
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
          queryKey: currentQueryKey,
          pageData: null,
          error: {
            code: 'NETWORK_ERROR',
            message:
              error instanceof Error && error.message
                ? error.message
                : 'Failed to load cases.',
          },
        });
      });

    return () => {
      requestSeqRef.current += 1;
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, query, queryKey, reloadToken]);

  const getCaseHref = useCallback(
    (caseId: string) => getDatasetScopedCaseHref(caseId, activeDatasetId),
    [activeDatasetId],
  );

  let viewState: CaseListViewState;
  const isCurrentLoaded =
    loaded !== null &&
    loaded.datasetId === activeDatasetId &&
    loaded.queryKey === queryKey;

  if (workspaceStatus === 'loading') {
    viewState = { status: 'loading', label: 'Loading workspace datasets…' };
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
  } else if (!isCurrentLoaded) {
    viewState = { status: 'loading', label: 'Loading cases…' };
  } else if (loaded.error) {
    viewState = {
      status: 'error',
      code: loaded.error.code,
      message: loaded.error.message,
      onRetry: handleRetry,
    };
  } else if (loaded.pageData) {
    viewState = {
      status: 'ready',
      rows: loaded.pageData.rows,
      total: loaded.pageData.total,
      page: loaded.pageData.page,
      pageSize: loaded.pageData.pageSize,
      datasetLabel: activeDataset
        ? `${activeDataset.name} (${activeDataset.scenario})`
        : activeDatasetId,
    };
  } else {
    viewState = { status: 'empty' };
  }

  return (
    <CaseListView
      state={viewState}
      getCaseHref={getCaseHref}
      controls={
        workspaceStatus === 'ready' && activeDatasetId
          ? {
              query,
              total: isCurrentLoaded ? (loaded.pageData?.total ?? 0) : 0,
              onQueryChange: handleQueryChange,
              onPageChange: handlePageChange,
              onResetFilters: handleResetFilters,
            }
          : undefined
      }
    />
  );
}
