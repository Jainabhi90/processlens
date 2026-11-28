import type {
  ImportScenarioOption,
  SelectedWorkbookMeta,
  WorkbookValidationResult,
} from './types';

/** Verified from src/fixtures/synthetic.ts (`scenario: 'procurement'`). */
export const DEFAULT_IMPORT_SCENARIO_OPTIONS: readonly ImportScenarioOption[] = [
  {
    value: 'procurement',
    label: 'Procurement',
  },
] as const;

/** Verified from src/server/config.ts (`MAX_UPLOAD_MB` default 10) and docs/architecture.md. */
export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const IMPORT_UNKNOWN_LABEL = 'Unknown';

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Formats an import count, preserving 0 as "0" and nullish/non-finite values as "Unknown".
 */
export function formatImportCount(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return IMPORT_UNKNOWN_LABEL;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(normalized);
}

/**
 * Formats a workbook row number, preserving 0 as "0" and null as "Unknown".
 */
export function formatImportRow(row: number | null | undefined): string {
  return formatImportCount(row);
}

/**
 * Formats optional text fields (such as sheet name or issue reason), returning "Unknown" when absent.
 */
export function formatImportText(value: string | null | undefined): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return IMPORT_UNKNOWN_LABEL;
  }
  return value;
}

/**
 * Formats byte sizes for display in upload limits and selected file metadata.
 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return IMPORT_UNKNOWN_LABEL;
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}

/**
 * Extracts the lowercase file extension (including leading dot), or null if none exists.
 */
export function getFileExtension(fileName: string): string | null {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return null;
  }
  return trimmed.slice(lastDot).toLowerCase();
}

/**
 * Validates that a selected file is a single .xlsx workbook and respects any optional byte limit.
 */
export function validateWorkbookFileSelection(
  file: SelectedWorkbookMeta,
  options?: { maxUploadBytes?: number },
): WorkbookValidationResult {
  const trimmedName = file.name.trim();
  const ext = getFileExtension(trimmedName);

  if (ext !== '.xlsx') {
    const extDetail = ext ? ` (${ext})` : ' (missing .xlsx extension)';
    return {
      valid: false,
      error: `Unsupported file "${trimmedName || 'unnamed'}"${extDetail}. Select a single .xlsx workbook.`,
    };
  }

  if (
    options?.maxUploadBytes !== undefined &&
    Number.isFinite(options.maxUploadBytes) &&
    options.maxUploadBytes > 0 &&
    file.size > options.maxUploadBytes
  ) {
    return {
      valid: false,
      error: `Selected file "${trimmedName}" (${formatByteSize(file.size)}) exceeds the ${formatByteSize(options.maxUploadBytes)} upload limit.`,
    };
  }

  return {
    valid: true,
    error: null,
  };
}
