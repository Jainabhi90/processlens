import type { StatusTone } from '../StatusLabel';
import type {
  ComplianceCategoryKey,
  ComplianceEvidenceCompleteness,
  ComplianceFindingStatus,
} from './types';

export const COMPLIANCE_UNKNOWN_LABEL = 'Unknown';
export const COMPLIANCE_MISSING_EVIDENCE_LABEL = 'Missing evidence';

export const COMPLIANCE_CATEGORY_ORDER: readonly ComplianceCategoryKey[] = [
  'mandatory_gaps',
  'unauthorized_routes',
  'review_rework',
  'incomplete_cases',
  'evidence_gaps',
] as const;

export const COMPLIANCE_CATEGORY_LABELS: Record<ComplianceCategoryKey, string> = {
  mandatory_gaps: 'Mandatory gaps',
  unauthorized_routes: 'Unauthorized routes',
  review_rework: 'Review / rework',
  incomplete_cases: 'Incomplete cases',
  evidence_gaps: 'Evidence gaps',
};

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Formats prepared counts and denominators, preserving 0 as "0" and null as "Unknown".
 */
export function formatComplianceCount(
  value: number | null | undefined,
): string {
  if (!isFiniteNumber(value)) {
    return COMPLIANCE_UNKNOWN_LABEL;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(normalized);
}

/**
 * Formats optional record strings, returning "Unknown" when nullish or blank.
 */
export function formatComplianceText(
  value: string | null | undefined,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return COMPLIANCE_UNKNOWN_LABEL;
  }
  return value;
}

/**
 * Formats supplied finding status ("pending" vs "final") into a factual StatusLabel spec.
 */
export function formatFindingStatus(
  status: ComplianceFindingStatus | null | undefined,
): { label: string; tone: StatusTone } {
  switch (status) {
    case 'final':
      return { label: 'Final', tone: 'info' };
    case 'pending':
      return { label: 'Pending', tone: 'warning' };
    default:
      return { label: COMPLIANCE_UNKNOWN_LABEL, tone: 'neutral' };
  }
}

/**
 * Formats supplied evidence completeness ("complete" vs "partial") into a factual StatusLabel spec.
 */
export function formatEvidenceCompleteness(
  completeness: ComplianceEvidenceCompleteness | null | undefined,
): { label: string; tone: StatusTone } {
  switch (completeness) {
    case 'complete':
      return { label: 'Complete evidence', tone: 'success' };
    case 'partial':
      return { label: 'Partial evidence', tone: 'warning' };
    default:
      return { label: 'Evidence: Unknown', tone: 'neutral' };
  }
}
