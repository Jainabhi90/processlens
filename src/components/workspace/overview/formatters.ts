import type { DatasetMetadata } from '../../../contracts/handoff';
import type { ProcessAnalyticsSummary } from '../../../intelligence/analytics';
import type {
  OverviewBottleneckSummary,
  OverviewMetricsData,
} from './types';

export const OVERVIEW_UNKNOWN_LABEL = 'Unknown';

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Formats a prepared integer/count value, preserving 0 as "0" and null as "Unknown".
 */
export function formatOverviewCount(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return OVERVIEW_UNKNOWN_LABEL;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(normalized);
}

/**
 * Formats a prepared numeric measurement, preserving 0 as "0" and null as "Unknown".
 */
export function formatOverviewNumber(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return OVERVIEW_UNKNOWN_LABEL;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(normalized);
}

/**
 * Formats a prepared minute duration, preserving 0 as "0 min" and null as "Unknown".
 */
export function formatOverviewMinutes(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return OVERVIEW_UNKNOWN_LABEL;
  }
  return `${formatOverviewNumber(value)} min`;
}

/**
 * Formats a prepared percentage value, preserving 0 as "0%" and null as "Unknown".
 */
export function formatOverviewPercent(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) {
    return OVERVIEW_UNKNOWN_LABEL;
  }
  return `${formatOverviewNumber(value)}%`;
}

/**
 * Formats optional prepared text, returning "Unknown" for null, undefined, or blank strings.
 */
export function formatOverviewText(value: string | null | undefined): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return OVERVIEW_UNKNOWN_LABEL;
  }
  return value;
}

/**
 * Maps canonical DatasetMetadata (GET /api/v1/datasets/:id) and
 * ProcessAnalyticsSummary (GET /api/v1/datasets/:id/analytics) into
 * OverviewMetricsData. Preserves 0 as 0, distinguishes final vs observed
 * elapsed timing, and leaves unavailable fields (mandatoryGaps, topVariants)
 * as null so they render as Unknown.
 */
export function buildOverviewMetricsFromApi(
  metadata: DatasetMetadata,
  analytics: ProcessAnalyticsSummary,
): OverviewMetricsData {
  const finalMedian = analytics.elapsed.finalElapsed.median;
  const observedMedian = analytics.elapsed.observedElapsed.median;

  let medianElapsedMin: number | null = null;
  let elapsedSubtitle = 'Final & observed elapsed: Unknown';

  if (finalMedian !== null) {
    medianElapsedMin = finalMedian;
    elapsedSubtitle =
      observedMedian !== null
        ? `Final (completed) · Observed: ${formatOverviewMinutes(observedMedian)}`
        : 'Final elapsed (completed cases)';
  } else if (observedMedian !== null) {
    medianElapsedMin = observedMedian;
    elapsedSubtitle = 'Observed elapsed (in-progress cases)';
  }

  const bottlenecks: OverviewBottleneckSummary[] =
    analytics.rankings.byAverageWait.map((item) => ({
      activity: item.activity,
      waitMin: item.meanWait,
      detail: `${formatOverviewCount(item.sampleCount)} samples · mean wait`,
    }));

  const displayName = metadata.name.trim()
    ? metadata.name
    : metadata.datasetId;

  return {
    datasetLabel: `${displayName} (${metadata.scenario})`,
    totalCases: metadata.counts.cases,
    completedCases: metadata.counts.completed,
    incompleteCases: metadata.counts.inProgress,
    mandatoryGaps: null,
    medianElapsedMin,
    elapsedSubtitle,
    leadingBottleneck: bottlenecks[0] ?? null,
    bottlenecks,
    topVariants: null,
  };
}

export interface OverviewFetchSuccess {
  ok: true;
  data: OverviewMetricsData;
}

export interface OverviewFetchFailure {
  ok: false;
  code: string;
  message: string;
}

export type OverviewFetchResult = OverviewFetchSuccess | OverviewFetchFailure;

function extractOverviewApiError(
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
    message: `Failed to load overview (HTTP ${httpStatus}).`,
  };
}

/**
 * Fetches canonical dataset metadata and process analytics for a dataset ID
 * using AbortSignal for cancellation on dataset switch.
 */
export async function fetchOverviewData(
  datasetId: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<OverviewFetchResult> {
  const encodedId = encodeURIComponent(datasetId);
  const [metaRes, analyticsRes] = await Promise.all([
    fetchImpl(`/api/v1/datasets/${encodedId}`, {
      method: 'GET',
      cache: 'no-store',
      signal,
    }),
    fetchImpl(`/api/v1/datasets/${encodedId}/analytics`, {
      method: 'GET',
      cache: 'no-store',
      signal,
    }),
  ]);

  const [metaBody, analyticsBody] = await Promise.all([
    metaRes.json().catch(() => null),
    analyticsRes.json().catch(() => null),
  ]);

  if (!metaRes.ok) {
    return {
      ok: false,
      ...extractOverviewApiError(metaBody, metaRes.status),
    };
  }
  if (!analyticsRes.ok) {
    return {
      ok: false,
      ...extractOverviewApiError(analyticsBody, analyticsRes.status),
    };
  }

  const metadata =
    metaBody && typeof metaBody === 'object'
      ? (metaBody as { data?: DatasetMetadata }).data
      : undefined;
  const analytics =
    analyticsBody && typeof analyticsBody === 'object'
      ? (analyticsBody as { data?: ProcessAnalyticsSummary }).data
      : undefined;

  if (!metadata || !analytics) {
    return {
      ok: false,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected response format from overview APIs.',
    };
  }

  return {
    ok: true,
    data: buildOverviewMetricsFromApi(metadata, analytics),
  };
}
