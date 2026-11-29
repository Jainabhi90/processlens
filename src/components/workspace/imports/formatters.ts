import type { ImportResult } from '../../../contracts';
import type {
  ImportScenarioOption,
  ImportValidationIssueItem,
  ImportValidationReportData,
  SelectedWorkbookMeta,
  WorkbookValidationResult,
} from './types';

/** Verified from src/contracts/handoff.ts (`scenarioSchema`). */
export const DEFAULT_IMPORT_SCENARIO_OPTIONS: readonly ImportScenarioOption[] = [
  {
    value: 'procurement',
    label: 'Procurement',
  },
  {
    value: 'client-delivery',
    label: 'Client Delivery',
  },
  {
    value: 'it-incident',
    label: 'IT Incident',
  },
  {
    value: 'onboarding',
    label: 'Onboarding',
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

export interface UploadWorkbookError {
  kind: 'error';
  httpStatus: number | null;
  code: string;
  message: string;
}

export type UploadWorkbookOutcome =
  | {
      kind: 'accepted';
      report: ImportValidationReportData;
    }
  | {
      kind: 'rejected';
      report: ImportValidationReportData;
      message: string;
    }
  | UploadWorkbookError;

function isImportResultPayload(value: unknown): value is ImportResult {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<ImportResult>;
  return (
    (candidate.status === 'ready' ||
      candidate.status === 'partial' ||
      candidate.status === 'rejected') &&
    candidate.counts !== undefined &&
    typeof candidate.counts === 'object' &&
    Array.isArray(candidate.issues)
  );
}

/**
 * Maps a canonical ImportResult payload to ImportValidationReportData,
 * preserving raw/accepted/ignored/quarantined/cases counts and sheet/row/reason issues.
 */
export function importResultToReportData(
  result: ImportResult,
  meta?: { fileName?: string | null; scenario?: string | null },
): ImportValidationReportData {
  const warnings = result.issues.filter((i) => i.severity === 'warning').length;
  const errors = result.issues.filter((i) => i.severity === 'fatal').length;

  const issues: ImportValidationIssueItem[] = result.issues.map(
    (issue, idx) => ({
      id: `${issue.code}-${issue.sheet}-${issue.row ?? 'none'}-${idx}`,
      sheet: issue.sheet,
      row: issue.row,
      reason: issue.message,
      severity: issue.severity === 'fatal' ? 'error' : 'warning',
      code: issue.code,
    }),
  );

  return {
    datasetId: result.datasetId,
    status: result.status,
    fileName: meta?.fileName ?? null,
    scenario: meta?.scenario ?? null,
    counts: {
      totalRows: result.counts.rawEvents,
      validRows: result.counts.accepted,
      warnings,
      errors,
      rawEvents: result.counts.rawEvents,
      accepted: result.counts.accepted,
      ignored: result.counts.ignored,
      quarantined: result.counts.quarantined,
      cases: result.counts.cases,
    },
    issues,
  };
}

/**
 * Uploads a single .xlsx workbook and scenario to POST /api/v1/datasets,
 * handling 201 (ready/partial), 422 (rejected with ImportResult details),
 * 400, 413, and sanitized 500 responses.
 */
export async function uploadWorkbookToApi(
  payload: { scenario: string; file: File },
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
  directUpload = false,
): Promise<UploadWorkbookOutcome> {
  const formData = new FormData();
  formData.append('scenario', payload.scenario);
  formData.append('file', payload.file, payload.file.name);

  let response: Response;
  try {
    if (directUpload) {
      const ticket = await fetchImpl('/api/v1/uploads', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: payload.file.name, size: payload.file.size, scenario: payload.scenario }) });
      if (!ticket.ok) response = ticket;
      else {
        const { data } = await ticket.json();
        const target = new URL(data.signedUrl);
        // Only send file bytes to the configured storage origin returned by our server.
        if (target.protocol !== 'https:' || !target.hostname.endsWith('.supabase.co')) throw new Error('Invalid storage destination.');
        const stored = await fetchImpl(target.toString(), { method: 'PUT', signal, body: payload.file, headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, credentials: 'omit' });
        if (!stored.ok) response = new Response(JSON.stringify({ error: { code: 'UPLOAD_FAILED', message: 'Workbook transfer failed. Please retry.' } }), { status: 503 });
        else response = await fetchImpl(`/api/v1/uploads/${encodeURIComponent(data.uploadId)}`, { method: 'POST', signal });
      }
    } else response = await fetchImpl('/api/v1/datasets', {
      method: 'POST',
      body: formData,
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }
    return {
      kind: 'error',
      httpStatus: null,
      code: 'NETWORK_ERROR',
      message: 'Network error while uploading workbook.',
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.ok) {
    const data =
      body && typeof body === 'object' ? (body as { data?: unknown }).data : null;
    if (isImportResultPayload(data)) {
      return {
        kind: 'accepted',
        report: importResultToReportData(data, {
          fileName: payload.file.name,
          scenario: payload.scenario,
        }),
      };
    }
    return {
      kind: 'error',
      httpStatus: response.status,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected response format from POST /api/v1/datasets.',
    };
  }

  const errorObj =
    body && typeof body === 'object'
      ? (body as { error?: { code?: unknown; message?: unknown; details?: unknown } })
          .error
      : undefined;

  const code =
    typeof errorObj?.code === 'string' && errorObj.code.length > 0
      ? errorObj.code
      : `HTTP_${response.status}`;

  const rawMessage =
    typeof errorObj?.message === 'string' && errorObj.message.trim().length > 0
      ? errorObj.message
      : null;

  if (response.status === 422 && isImportResultPayload(errorObj?.details)) {
    return {
      kind: 'rejected',
      report: importResultToReportData(errorObj.details, {
        fileName: payload.file.name,
        scenario: payload.scenario,
      }),
      message: rawMessage ?? 'Workbook validation failed.',
    };
  }

  if (response.status >= 500) {
    return {
      kind: 'error',
      httpStatus: response.status,
      code,
      message:
        rawMessage && !rawMessage.includes('\n') && rawMessage.length <= 200
          ? rawMessage
          : 'Import service encountered an internal error. Please try again.',
    };
  }

  return {
    kind: 'error',
    httpStatus: response.status,
    code,
    message:
      rawMessage ??
      (response.status === 413
        ? 'Upload exceeds size limit.'
        : 'Workbook upload request was rejected.'),
  };
}
