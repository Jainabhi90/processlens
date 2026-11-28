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
