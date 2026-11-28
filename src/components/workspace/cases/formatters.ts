import type { CaseResult, SOPStep } from '@/contracts';
import type { CaseDetail, CasePage } from '@/contracts/handoff';
import type { StatusTone } from '../StatusLabel';
import type { CaseListQuery } from './types';

export const CASE_UNKNOWN_LABEL = 'Unknown';
export const CASE_MISSING_EVIDENCE_LABEL = 'Missing evidence';

const IST_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  hourCycle: 'h23',
});

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Formats a numeric count, keeping 0 as "0" and nullish/non-finite values as "Unknown".
 */
export function formatCaseCount(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return CASE_UNKNOWN_LABEL;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(normalized);
}

/**
 * Formats a prepared minute duration, keeping 0 as "0 min" and null as "Unknown".
 */
export function formatCaseMinutes(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return CASE_UNKNOWN_LABEL;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(normalized);
  return `${formatted} min`;
}

/**
 * Formats epoch milliseconds in IST (Asia/Kolkata), preserving 0 ms while rendering null as "Unknown".
 */
export function formatIstTimestamp(ms: number | null | undefined): string {
  if (!isFiniteNumber(ms)) {
    return CASE_UNKNOWN_LABEL;
  }
  const normalized = Object.is(ms, -0) ? 0 : ms;
  return `${IST_DATE_TIME_FORMATTER.format(new Date(normalized))} IST`;
}

/**
 * Formats optional text fields, returning "Unknown" for null, undefined, or blank strings.
 */
export function formatCaseText(value: string | null | undefined): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return CASE_UNKNOWN_LABEL;
  }
  return value;
}

/**
 * Maps elapsed kind values to readable labels.
 */
export function formatElapsedKind(
  kind: CaseResult['elapsedKind'] | null | undefined,
): { label: string; tone: StatusTone } {
  switch (kind) {
    case 'final':
      return { label: 'Final', tone: 'success' };
    case 'observed':
      return { label: 'Observed', tone: 'info' };
    case 'unknown':
    default:
      return { label: 'Unknown', tone: 'neutral' };
  }
}

/**
 * Maps case dataQuality values to accessible text labels and tones.
 */
export function formatDataQuality(
  quality: CaseResult['dataQuality'] | null | undefined,
): { label: string; tone: StatusTone } {
  switch (quality) {
    case 'complete':
      return { label: 'Complete', tone: 'success' };
    case 'partial':
      return { label: 'Partial', tone: 'warning' };
    case 'invalid':
      return { label: 'Invalid', tone: 'danger' };
    default:
      return { label: CASE_UNKNOWN_LABEL, tone: 'neutral' };
  }
}

/**
 * Maps case lifecycle status strings to StatusLabel presentation.
 */
export function formatCaseStatus(
  status: string | null | undefined,
): { label: string; tone: StatusTone } {
  const text = formatCaseText(status);
  const normalized = text.trim().toLowerCase();

  if (normalized === 'completed' || normalized === 'complete') {
    return { label: text, tone: 'success' };
  }
  if (normalized === 'in progress' || normalized === 'open') {
    return { label: text, tone: 'info' };
  }
  if (normalized === 'invalid' || normalized === 'failed') {
    return { label: text, tone: 'danger' };
  }
  return { label: text, tone: 'neutral' };
}

/**
 * Builds the default detail route path for a case ID.
 */
export function getDefaultCaseHref(caseId: string): string {
  return `/cases/${encodeURIComponent(caseId)}`;
}

/**
 * Builds a dataset-scoped detail route path for a case ID.
 */
export function getDatasetScopedCaseHref(
  caseId: string,
  datasetId?: string | null,
): string {
  const base = getDefaultCaseHref(caseId);
  if (!datasetId) {
    return base;
  }
  return `${base}?datasetId=${encodeURIComponent(datasetId)}`;
}

export const DEFAULT_CASE_PAGE_SIZE = 25;
export const MAX_CASE_PAGE_SIZE = 100;

export function clampCasePageSize(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_CASE_PAGE_SIZE;
  }
  return Math.min(MAX_CASE_PAGE_SIZE, Math.max(1, Math.trunc(value)));
}

export function buildCaseListSearchParams(
  query: CaseListQuery,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of [
    'q',
    'status',
    'priority',
    'complexity',
    'site',
    'channel',
    'variant',
  ] as const) {
    const val = query[key]?.trim();
    if (val) {
      params.set(key, val);
    }
  }
  params.set('page', String(Math.max(1, Math.trunc(query.page || 1))));
  params.set('pageSize', String(clampCasePageSize(query.pageSize)));
  return params;
}

export function parseCaseListSearchParams(
  searchParams: Pick<URLSearchParams, 'get'>,
): CaseListQuery {
  const rawPage = Number(searchParams.get('page') ?? '1');
  const rawPageSize = Number(
    searchParams.get('pageSize') ?? String(DEFAULT_CASE_PAGE_SIZE),
  );
  return {
    q: searchParams.get('q') ?? undefined,
    status: searchParams.get('status') ?? undefined,
    priority: searchParams.get('priority') ?? undefined,
    complexity: searchParams.get('complexity') ?? undefined,
    site: searchParams.get('site') ?? undefined,
    channel: searchParams.get('channel') ?? undefined,
    variant: searchParams.get('variant') ?? undefined,
    page:
      Number.isFinite(rawPage) && rawPage >= 1 ? Math.trunc(rawPage) : 1,
    pageSize: clampCasePageSize(rawPageSize),
  };
}

/**
 * Derives the ordered expected SOP path for a case route from SOP steps.
 */
export function deriveExpectedPathFromSop(
  sop: readonly SOPStep[],
  route: string,
): string[] | null {
  if (sop.length === 0) {
    return null;
  }
  const routeSteps = sop.filter((step) => step.route === route);
  const selected =
    routeSteps.length > 0
      ? routeSteps
      : sop.filter((step) => step.route === 'Standard');
  if (selected.length === 0) {
    return null;
  }
  return [...selected]
    .sort((a, b) => a.sequence - b.sequence)
    .map((step) => step.activity);
}

export type CaseApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

function extractCaseApiError(
  payload: unknown,
  httpStatus: number,
): { code: string; message: string } {
  if (payload && typeof payload === 'object') {
    const err = (payload as { error?: { code?: unknown; message?: unknown } })
      .error;
    if (err) {
      const code =
        typeof err.code === 'string' && err.code.length > 0
          ? err.code
          : `HTTP_${httpStatus}`;
      const message =
        typeof err.message === 'string' && err.message.trim().length > 0
          ? err.message
          : `Request failed (HTTP ${httpStatus}).`;
      return { code, message };
    }
  }
  return {
    code: `HTTP_${httpStatus}`,
    message: `Request failed (HTTP ${httpStatus}).`,
  };
}

export async function fetchCaseListPage(
  datasetId: string,
  query: CaseListQuery,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<CaseApiResult<CasePage>> {
  const params = buildCaseListSearchParams(query);
  const response = await fetchImpl(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/cases?${params.toString()}`,
    { method: 'GET', cache: 'no-store', signal },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    return { ok: false, ...extractCaseApiError(body, response.status) };
  }
  const data =
    body && typeof body === 'object' ? (body as { data?: CasePage }).data : null;
  if (!data || !Array.isArray(data.rows)) {
    return {
      ok: false,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected response format from case list API.',
    };
  }
  return { ok: true, data };
}

export async function fetchCaseDetailRecord(
  datasetId: string,
  caseId: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<CaseApiResult<CaseDetail>> {
  const response = await fetchImpl(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/cases/${encodeURIComponent(caseId)}`,
    { method: 'GET', cache: 'no-store', signal },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    return { ok: false, ...extractCaseApiError(body, response.status) };
  }
  const data =
    body && typeof body === 'object'
      ? (body as { data?: CaseDetail }).data
      : null;
  if (!data || !data.result) {
    return {
      ok: false,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected response format from case detail API.',
    };
  }
  return { ok: true, data };
}
