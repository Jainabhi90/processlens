'use client';

import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import {
  applyDatasetSelection,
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
}

const DEFAULT_UNAVAILABLE_CONFIG: WorkspaceDatasetConfig = {
  status: 'unavailable',
  options: [],
};

const WorkspaceDatasetContext =
  createContext<WorkspaceDatasetContextValue | null>(null);

export interface WorkspaceDatasetProviderProps {
  config?: WorkspaceDatasetConfig;
  initialCaseId?: string | null;
  children?: ReactNode;
}

/**
 * Holds the shared active dataset ID and case selection for the workspace shell,
 * automatically clearing stale case selection whenever the dataset changes.
 */
export function WorkspaceDatasetProvider({
  config = DEFAULT_UNAVAILABLE_CONFIG,
  initialCaseId = null,
  children,
}: WorkspaceDatasetProviderProps) {
  const [selection, setSelection] = useState<WorkspaceDatasetSelectionState>(
    () => ({
      activeDatasetId:
        config.status === 'ready'
          ? resolveNextActiveDatasetId(config.options, config.initialDatasetId)
          : null,
      selectedCaseId: initialCaseId,
    }),
  );

  const effectiveDatasetId = useMemo(() => {
    if (config.status !== 'ready') {
      return null;
    }
    if (
      selection.activeDatasetId &&
      config.options.some(
        (option) => option.datasetId === selection.activeDatasetId,
      )
    ) {
      return selection.activeDatasetId;
    }
    return resolveNextActiveDatasetId(config.options, config.initialDatasetId);
  }, [config.status, config.options, config.initialDatasetId, selection.activeDatasetId]);

  const effectiveCaseId =
    effectiveDatasetId === selection.activeDatasetId
      ? selection.selectedCaseId
      : null;

  const activeDataset = useMemo(
    () =>
      config.options.find(
        (option) => option.datasetId === effectiveDatasetId,
      ) ?? null,
    [config.options, effectiveDatasetId],
  );

  const selectDataset = useCallback(
    (datasetId: string | null) => {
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
    [effectiveDatasetId],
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
      status: config.status,
      options: config.options,
      activeDatasetId: effectiveDatasetId,
      activeDataset,
      selectedCaseId: effectiveCaseId,
      statusMessage: config.statusMessage,
      selectDataset,
      selectCase,
      clearCaseSelection,
    }),
    [
      config.status,
      config.options,
      config.statusMessage,
      effectiveDatasetId,
      activeDataset,
      effectiveCaseId,
      selectDataset,
      selectCase,
      clearCaseSelection,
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
