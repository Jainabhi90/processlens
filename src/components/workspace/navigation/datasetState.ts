export interface WorkspaceDatasetOption {
  datasetId: string;
  name: string;
  scenario: string;
}

export type WorkspaceDatasetSelectionStatus =
  | 'ready'
  | 'loading'
  | 'empty'
  | 'unavailable';

export interface WorkspaceDatasetConfig {
  status: WorkspaceDatasetSelectionStatus;
  options: readonly WorkspaceDatasetOption[];
  initialDatasetId?: string | null;
  statusMessage?: string;
}

export interface WorkspaceDatasetSelectionState {
  activeDatasetId: string | null;
  selectedCaseId: string | null;
}

/**
 * Resolves a valid active dataset ID from the supplied options, preferring
 * preferredId when present and otherwise falling back to the first option.
 */
export function resolveNextActiveDatasetId(
  options: readonly WorkspaceDatasetOption[],
  preferredId?: string | null,
): string | null {
  if (options.length === 0) {
    return null;
  }

  if (
    preferredId &&
    options.some((option) => option.datasetId === preferredId)
  ) {
    return preferredId;
  }

  return options[0]?.datasetId ?? null;
}

/**
 * Updates the active dataset ID and clears any stale selectedCaseId when the
 * dataset changes.
 */
export function applyDatasetSelection(
  previous: WorkspaceDatasetSelectionState,
  nextDatasetId: string | null,
): WorkspaceDatasetSelectionState {
  if (previous.activeDatasetId === nextDatasetId) {
    return previous;
  }

  return {
    activeDatasetId: nextDatasetId,
    selectedCaseId: null,
  };
}

/**
 * Returns true when the pathname represents a case detail route (for example,
 * /cases/CASE-101 or /dataset-preview/cases/SYN-1), excluding /cases itself.
 */
export function isCaseDetailPathname(
  pathname: string | null | undefined,
): boolean {
  if (!pathname) {
    return false;
  }
  const clean = pathname.split(/[?#]/, 1)[0] ?? '';
  return /(?:^|\/)cases\/[^/]+(?:\/.*)?$/.test(clean);
}
