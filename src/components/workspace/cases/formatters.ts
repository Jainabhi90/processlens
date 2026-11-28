import type { CaseResult } from '@/contracts';
import type { StatusTone } from '../StatusLabel';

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
