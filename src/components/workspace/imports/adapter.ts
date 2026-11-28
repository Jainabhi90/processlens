import type { ImportResult } from '@/contracts';
import type {
  ImportScenarioOption,
  ImportValidationReportData,
  ImportValidationStatus,
} from './types';

export const WORKSPACE_SCENARIO_OPTIONS: readonly ImportScenarioOption[] = [
  { value: 'procurement', label: 'Procure-to-Pay' },
  { value: 'client-delivery', label: 'Client Delivery' },
  { value: 'it-incident', label: 'IT Incident' },
  { value: 'onboarding', label: 'Employee Onboarding' },
] as const;

export function mapImportResultToReportData(
  result: ImportResult,
  fileName?: string | null,
  scenario?: string | null,
): ImportValidationReportData {
  let status: ImportValidationStatus = 'unknown';
  if (result.status === 'ready') {
    status = 'ready';
  } else if (result.status === 'partial') {
    status = 'partial';
  } else if (result.status === 'rejected') {
    status = 'invalid';
  }

  const warnings = result.issues.filter((i) => i.severity === 'warning').length;
  const errors = result.issues.filter((i) => i.severity === 'fatal').length;

  return {
    status,
    fileName: fileName ?? null,
    scenario: scenario ?? null,
    counts: {
      totalRows: result.counts.rawEvents,
      validRows: result.counts.accepted,
      warnings,
      errors,
    },
    issues: result.issues.map((i, index) => ({
      id: `issue-${index}`,
      sheet: i.sheet ?? null,
      row: i.row ?? null,
      reason: i.message,
      severity: i.severity === 'fatal' ? 'error' : 'warning',
      code: i.code,
    })),
  };
}
