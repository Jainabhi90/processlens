import type { CohortFilter } from '@/contracts/handoff';

export type BenchmarkExportFormat = 'csv' | 'json';

const SUPPORTED_EXPORT_FILTER_KEYS = [
  'q',
  'status',
  'priority',
  'complexity',
  'site',
  'channel',
  'variant',
] as const;

/**
 * Builds the canonical GET /api/v1/datasets/:id/export URL using only
 * supported CohortFilter keys (never pagination params), so exports always
 * return the complete filtered cohort.
 */
export function buildBenchmarkExportUrl(
  datasetId: string,
  format: BenchmarkExportFormat,
  filter?: Readonly<CohortFilter>,
): string {
  const params = new URLSearchParams();
  params.set('format', format);

  if (filter) {
    for (const key of SUPPORTED_EXPORT_FILTER_KEYS) {
      const value = filter[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        params.set(key, value.trim());
      }
    }
  }

  return `/api/v1/datasets/${encodeURIComponent(datasetId)}/export?${params.toString()}`;
}

function parseDownloadFilename(
  contentDisposition: string | null,
  fallback: string,
): string {
  if (!contentDisposition) {
    return fallback;
  }
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1]?.trim() || fallback;
}

/**
 * Fetches the canonical export endpoint and triggers a browser file download,
 * throwing a clean error if the server rejects the export.
 */
export async function downloadBenchmarkExport(
  datasetId: string,
  format: BenchmarkExportFormat,
  filter?: Readonly<CohortFilter>,
  fetchImpl: typeof fetch = fetch,
): Promise<{ filename: string; bytes: number }> {
  const url = buildBenchmarkExportUrl(datasetId, format, filter);
  const response = await fetchImpl(url, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const msg =
      body &&
      typeof body === 'object' &&
      (body as { error?: { message?: unknown } }).error?.message;
    throw new Error(
      typeof msg === 'string' && msg.trim().length > 0
        ? msg
        : `Export failed (HTTP ${response.status}).`,
    );
  }

  const blob = await response.blob();
  const fallback = `processlens-${datasetId}.${format}`;
  const filename = parseDownloadFilename(
    response.headers.get('content-disposition'),
    fallback,
  );

  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return { filename, bytes: blob.size };
}
