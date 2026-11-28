'use client';

import type { ChangeEvent } from 'react';
import { useId } from 'react';
import { useWorkspaceDataset } from './DatasetContext';
import type { WorkspaceDatasetSelectionStatus } from './datasetState';
import styles from './DatasetSelector.module.css';

export interface DatasetSelectorProps {
  /** Called after the active dataset ID changes so the shell can clear stale case routes. */
  onDatasetChange?: (nextDatasetId: string | null, previousDatasetId: string | null) => void;
  className?: string;
}

function getStatusMeta(
  status: WorkspaceDatasetSelectionStatus,
  scenario?: string,
): {
  pillLabel: string;
  placeholder: string;
  description: string;
  pillClass: string;
} {
  switch (status) {
    case 'loading':
      return {
        pillLabel: 'Loading',
        placeholder: 'Loading datasets…',
        description: 'Loading available datasets from the workspace.',
        pillClass: styles.statusLoading,
      };
    case 'empty':
      return {
        pillLabel: '0 datasets',
        placeholder: 'No datasets available',
        description: 'No datasets are currently available in the workspace.',
        pillClass: styles.statusEmpty,
      };
    case 'error':
      return {
        pillLabel: 'Load error',
        placeholder: 'Failed to load datasets',
        description: 'Failed to load datasets from the workspace.',
        pillClass: styles.statusError,
      };
    case 'unavailable':
      return {
        pillLabel: 'API pending',
        placeholder: 'Dataset unavailable (API pending)',
        description:
          'Dataset selection is unavailable until the dataset list API is connected.',
        pillClass: styles.statusUnavailable,
      };
    case 'ready':
      return {
        pillLabel: scenario ? `Scenario: ${scenario}` : 'Active',
        placeholder: 'Select a dataset',
        description: 'Select the active workspace dataset.',
        pillClass: styles.statusReady,
      };
  }
}

/**
 * Keyboard-accessible active dataset selector rendered in the WorkspaceShell header,
 * supporting ready, loading, empty, and unavailable states.
 */
export function DatasetSelector({
  onDatasetChange,
  className,
}: DatasetSelectorProps) {
  const selectId = useId();
  const descId = useId();
  const {
    status,
    options,
    activeDatasetId,
    activeDataset,
    statusMessage,
    selectDataset,
  } = useWorkspaceDataset();

  const meta = getStatusMeta(status, activeDataset?.scenario);
  const effectiveDescription = statusMessage ?? meta.description;
  const isDisabled = status !== 'ready' || options.length === 0;

  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const nextDatasetId = event.target.value || null;
    const previousDatasetId = activeDatasetId;
    if (nextDatasetId === previousDatasetId) {
      return;
    }
    selectDataset(nextDatasetId);
    onDatasetChange?.(nextDatasetId, previousDatasetId);
  };

  const rootClassName = [styles.container, className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <label htmlFor={selectId} className={styles.label}>
        Dataset
      </label>

      <select
        id={selectId}
        className={styles.select}
        value={isDisabled ? '' : (activeDatasetId ?? '')}
        disabled={isDisabled}
        aria-label="Active dataset"
        aria-describedby={descId}
        title={effectiveDescription}
        onChange={handleChange}
      >
        {isDisabled ? (
          <option value="">{meta.placeholder}</option>
        ) : (
          options.map((option) => (
            <option key={option.datasetId} value={option.datasetId}>
              {option.name} ({option.scenario})
            </option>
          ))
        )}
      </select>

      <span className={`${styles.statusPill} ${meta.pillClass}`}>
        {meta.pillLabel}
      </span>

      <span id={descId} className={styles.srOnly}>
        {effectiveDescription}
      </span>
    </div>
  );
}
