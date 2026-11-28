'use client';

import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  applyDatasetSelection,
  fetchWorkspaceDatasets,
  resolveNextActiveDatasetId,
  type WorkspaceDatasetConfig,
  type WorkspaceDatasetOption,
  type WorkspaceDatasetSelectionState,
  type WorkspaceDatasetSelectionStatus,
} from './datasetState';

export interface WorkspaceDatasetContextValue {
  status: WorkspaceDatasetSelectionStatus;
  options: readonly WorkspaceDatasetOption[];
  activeDatasetId: string | null;
  activeDataset: WorkspaceDatasetOption | null;
  selectedCaseId: string | null;
  statusMessage?: string;
  selectDataset: (datasetId: string | null) => void;
  selectCase: (caseId: string | null) => void;
  clearCaseSelection: () => void;
  refreshDatasets: (preferredDatasetId?: string | null) => Promise<void>;
}

const DATASET_STORAGE_KEY = 'processlens.activeDatasetId';

function readStoredDatasetId(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const stored = window.sessionStorage.getItem(DATASET_STORAGE_KEY);
    return stored && stored.length > 0 ? stored : null;
  } catch {
    return null;
  }
}

function writeStoredDatasetId(datasetId: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (datasetId) {
      window.sessionStorage.setItem(DATASET_STORAGE_KEY, datasetId);
    } else {
      window.sessionStorage.removeItem(DATASET_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === 'Aborted')
  );
}

const WorkspaceDatasetContext =
  createContext<WorkspaceDatasetContextValue | null>(null);

export interface WorkspaceDatasetProviderProps {
  config?: WorkspaceDatasetConfig;
  initialCaseId?: string | null;
  children?: ReactNode;
}

interface LiveDatasetState {
  status: WorkspaceDatasetSelectionStatus;
  options: readonly WorkspaceDatasetOption[];
  statusMessage?: string;
}

/**
 * Holds the shared active dataset ID and case selection for the workspace shell,
 * loading persisted datasets from GET /api/v1/datasets when no explicit config
 * is supplied and automatically clearing stale case selection on dataset switch.
 */
export function WorkspaceDatasetProvider({
  config,
  initialCaseId = null,
  children,
}: WorkspaceDatasetProviderProps) {
  const isControlled = config !== undefined;

  const [liveState, setLiveState] = useState<LiveDatasetState>({
    status: 'loading',
    options: [],
  });

  const activeConfig = config ?? liveState;

  const [selection, setSelection] = useState<WorkspaceDatasetSelectionState>(
    () => ({
      activeDatasetId:
        config?.status === 'ready'
          ? resolveNextActiveDatasetId(config.options, config.initialDatasetId)
          : null,
      selectedCaseId: initialCaseId,
    }),
  );

  const activeDatasetIdRef = useRef<string | null>(selection.activeDatasetId);
  const preferredDatasetIdRef = useRef<string | null>(
    config?.initialDatasetId ?? null,
  );
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  const effectiveDatasetId = useMemo(() => {
    if (activeConfig.status !== 'ready') {
      return null;
    }
    if (
      selection.activeDatasetId &&
      activeConfig.options.some(
        (option) => option.datasetId === selection.activeDatasetId,
      )
    ) {
      return selection.activeDatasetId;
    }
    return resolveNextActiveDatasetId(
      activeConfig.options,
      config?.initialDatasetId,
    );
  }, [
    activeConfig.status,
    activeConfig.options,
    config?.initialDatasetId,
    selection.activeDatasetId,
  ]);

  useEffect(() => {
    activeDatasetIdRef.current = effectiveDatasetId;
  }, [effectiveDatasetId]);

  const applyFetchResult = useCallback(
    (result: Awaited<ReturnType<typeof fetchWorkspaceDatasets>>) => {
      if (result.status === 'ready') {
        const candidateId =
          preferredDatasetIdRef.current ??
          activeDatasetIdRef.current ??
          readStoredDatasetId();
        const nextDatasetId = resolveNextActiveDatasetId(
          result.options,
          candidateId,
        );
        preferredDatasetIdRef.current = nextDatasetId;
        writeStoredDatasetId(nextDatasetId);
        setLiveState({
          status: 'ready',
          options: result.options,
        });
        setSelection((prev) => {
          if (prev.activeDatasetId === nextDatasetId) {
            return prev;
          }
          return {
            activeDatasetId: nextDatasetId,
            selectedCaseId: null,
          };
        });
        return;
      }

      if (result.status === 'empty') {
        preferredDatasetIdRef.current = null;
        writeStoredDatasetId(null);
        setLiveState({
          status: 'empty',
          options: [],
        });
        setSelection({
          activeDatasetId: null,
          selectedCaseId: null,
        });
        return;
      }

      setLiveState({
        status: 'error',
        options: [],
        statusMessage: result.statusMessage,
      });
      setSelection({
        activeDatasetId: null,
        selectedCaseId: null,
      });
    },
    [],
  );

  const applyFetchError = useCallback((error: unknown) => {
    setLiveState({
      status: 'error',
      options: [],
      statusMessage:
        error instanceof Error && error.message
          ? error.message
          : 'Failed to load datasets.',
    });
    setSelection({
      activeDatasetId: null,
      selectedCaseId: null,
    });
  }, []);

  const loadDatasets = useCallback(
    async (preferredDatasetId?: string | null) => {
      if (isControlled) {
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const requestSeq = ++requestSeqRef.current;

      if (preferredDatasetId !== undefined) {
        preferredDatasetIdRef.current = preferredDatasetId;
      }

      setLiveState((prev) =>
        prev.status === 'loading'
          ? prev
          : { status: 'loading', options: prev.options },
      );

      try {
        const result = await fetchWorkspaceDatasets(fetch, controller.signal);
        if (controller.signal.aborted || requestSeq !== requestSeqRef.current) {
          return;
        }
        applyFetchResult(result);
      } catch (error) {
        if (
          controller.signal.aborted ||
          requestSeq !== requestSeqRef.current ||
          isAbortError(error)
        ) {
          return;
        }
        applyFetchError(error);
      }
    },
    [applyFetchError, applyFetchResult, isControlled],
  );

  useEffect(() => {
    if (isControlled) {
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestSeq = ++requestSeqRef.current;

    fetchWorkspaceDatasets(fetch, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || requestSeq !== requestSeqRef.current) {
          return;
        }
        applyFetchResult(result);
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          requestSeq !== requestSeqRef.current ||
          isAbortError(error)
        ) {
          return;
        }
        applyFetchError(error);
      });

    return () => {
      requestSeqRef.current += 1;
      controller.abort();
    };
  }, [applyFetchError, applyFetchResult, isControlled]);

  const effectiveCaseId =
    effectiveDatasetId === selection.activeDatasetId
      ? selection.selectedCaseId
      : null;

  const activeDataset = useMemo(
    () =>
      activeConfig.options.find(
        (option) => option.datasetId === effectiveDatasetId,
      ) ?? null,
    [activeConfig.options, effectiveDatasetId],
  );

  const selectDataset = useCallback(
    (datasetId: string | null) => {
      preferredDatasetIdRef.current = datasetId;
      if (!isControlled) {
        writeStoredDatasetId(datasetId);
      }
      setSelection((prev) =>
        applyDatasetSelection(
          {
            activeDatasetId: effectiveDatasetId,
            selectedCaseId: prev.selectedCaseId,
          },
          datasetId,
        ),
      );
    },
    [effectiveDatasetId, isControlled],
  );

  const selectCase = useCallback(
    (caseId: string | null) => {
      setSelection({
        activeDatasetId: effectiveDatasetId,
        selectedCaseId: caseId,
      });
    },
    [effectiveDatasetId],
  );

  const clearCaseSelection = useCallback(() => {
    setSelection((prev) => ({
      activeDatasetId: prev.activeDatasetId,
      selectedCaseId: null,
    }));
  }, []);

  const value = useMemo<WorkspaceDatasetContextValue>(
    () => ({
      status: activeConfig.status,
      options: activeConfig.options,
      activeDatasetId: effectiveDatasetId,
      activeDataset,
      selectedCaseId: effectiveCaseId,
      statusMessage: activeConfig.statusMessage,
      selectDataset,
      selectCase,
      clearCaseSelection,
      refreshDatasets: loadDatasets,
    }),
    [
      activeConfig.status,
      activeConfig.options,
      activeConfig.statusMessage,
      effectiveDatasetId,
      activeDataset,
      effectiveCaseId,
      selectDataset,
      selectCase,
      clearCaseSelection,
      loadDatasets,
    ],
  );

  return (
    <WorkspaceDatasetContext.Provider value={value}>
      {children}
    </WorkspaceDatasetContext.Provider>
  );
}

/**
 * Returns the shared workspace dataset selection context.
 * Must be used within WorkspaceDatasetProvider (provided by WorkspaceShell).
 */
export function useWorkspaceDataset(): WorkspaceDatasetContextValue {
  const ctx = useContext(WorkspaceDatasetContext);
  if (!ctx) {
    throw new Error(
      'useWorkspaceDataset must be used inside WorkspaceDatasetProvider.',
    );
  }
  return ctx;
}

/**
 * Returns the workspace dataset selection context when available, or null.
 */
export function useOptionalWorkspaceDataset(): WorkspaceDatasetContextValue | null {
  return useContext(WorkspaceDatasetContext);
}
