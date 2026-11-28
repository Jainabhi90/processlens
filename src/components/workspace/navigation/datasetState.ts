import type { DatasetMetadata } from '../../../contracts/handoff';

export interface WorkspaceDatasetOption {
  datasetId: string;
  name: string;
  scenario: string;
  metadata?: DatasetMetadata;
}

export type WorkspaceDatasetSelectionStatus =
  | 'ready'
  | 'loading'
  | 'empty'
  | 'error'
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

export interface WorkspaceDatasetFetchResult {
  status: 'ready' | 'empty' | 'error';
  options: readonly WorkspaceDatasetOption[];
  statusMessage?: string;
}

/**
 * Maps a canonical DatasetMetadata record from GET /api/v1/datasets into
 * a WorkspaceDatasetOption while preserving the full metadata record.
 */
export function datasetMetadataToOption(
  metadata: DatasetMetadata,
): WorkspaceDatasetOption {
  return {
    datasetId: metadata.datasetId,
    name: metadata.name.trim() ? metadata.name : metadata.datasetId,
    scenario: metadata.scenario,
    metadata,
  };
}

function isDatasetMetadataRecord(value: unknown): value is DatasetMetadata {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<DatasetMetadata>;
  return (
    typeof candidate.datasetId === 'string' &&
    candidate.datasetId.length > 0 &&
    typeof candidate.name === 'string' &&
    typeof candidate.scenario === 'string' &&
    candidate.scenario.length > 0
  );
}

function extractApiErrorMessage(payload: unknown, httpStatus: number): string {
  if (payload && typeof payload === 'object') {
    const record = payload as { error?: { message?: unknown } };
    if (
      record.error &&
      typeof record.error.message === 'string' &&
      record.error.message.trim().length > 0
    ) {
      return record.error.message;
    }
  }
  return `Failed to load datasets (HTTP ${httpStatus}).`;
}

/**
 * Fetches GET /api/v1/datasets using the canonical DatasetMetadata[] envelope
 * and normalizes into ready, empty, or error workspace dataset state.
 */
export async function fetchWorkspaceDatasets(
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<WorkspaceDatasetFetchResult> {
  const response = await fetchImpl('/api/v1/datasets', {
    method: 'GET',
    cache: 'no-store',
    signal,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      return {
        status: 'error',
        options: [],
        statusMessage: `Failed to load datasets (HTTP ${response.status}).`,
      };
    }
    return {
      status: 'error',
      options: [],
      statusMessage: 'Invalid JSON received from GET /api/v1/datasets.',
    };
  }

  if (!response.ok) {
    return {
      status: 'error',
      options: [],
      statusMessage: extractApiErrorMessage(payload, response.status),
    };
  }

  const data =
    payload && typeof payload === 'object'
      ? (payload as { data?: unknown }).data
      : undefined;

  if (!Array.isArray(data) || !data.every(isDatasetMetadataRecord)) {
    return {
      status: 'error',
      options: [],
      statusMessage: 'Unexpected response format from GET /api/v1/datasets.',
    };
  }

  const options = data.map(datasetMetadataToOption);
  if (options.length === 0) {
    return {
      status: 'empty',
      options: [],
    };
  }

  return {
    status: 'ready',
    options,
  };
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
