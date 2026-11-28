export interface ImportScenarioOption {
  value: string;
  label: string;
  description?: string;
}

export interface SelectedWorkbookMeta {
  name: string;
  size: number;
  type?: string;
}

export interface WorkbookValidationResult {
  valid: boolean;
  error: string | null;
}

export interface WorkbookImportFormProps {
  /** Verified scenario choices; defaults to repo-verified scenario options. */
  scenarioOptions?: readonly ImportScenarioOption[];
  /** Controlled selected scenario value. */
  scenario?: string;
  /** Initial scenario value for uncontrolled usage. */
  defaultScenario?: string;
  onScenarioChange?: (scenario: string) => void;
  /** Optional upload limit in bytes (for example, 10 * 1024 * 1024 for 10 MB). */
  maxUploadBytes?: number;
  /** Heading for reuse across /imports and Benchmark Lab. */
  title?: string;
  description?: string;
  submitLabel?: string;
  /** Keep false until backend upload/import integration is wired up. */
  serviceReady?: boolean;
  checkingConnection?: boolean;
  isSubmitting?: boolean;
  pendingNotice?: string;
  onRetryConnection?: () => void;
  onFileSelect?: (file: File | null) => void;
  onSubmit?: (payload: { scenario: string; file: File }) => void;
  className?: string;
}

export type ImportValidationStatus =
  | 'ready'
  | 'partial'
  | 'rejected'
  | 'invalid'
  | 'pending'
  | 'unknown';

export interface ImportValidationCounts {
  totalRows: number | null;
  validRows?: number | null;
  warnings: number | null;
  errors: number | null;
  rawEvents?: number | null;
  accepted?: number | null;
  ignored?: number | null;
  quarantined?: number | null;
  cases?: number | null;
}

export interface ImportValidationIssueItem {
  id?: string;
  sheet: string | null;
  row: number | null;
  reason: string | null;
  severity?: 'warning' | 'error';
  code?: string | null;
}

export interface ImportValidationReportData {
  datasetId?: string | null;
  status: ImportValidationStatus;
  fileName?: string | null;
  scenario?: string | null;
  counts: ImportValidationCounts;
  issues: readonly ImportValidationIssueItem[] | null;
}

export interface ImportValidationReportProps {
  report: ImportValidationReportData | null;
  isLoading?: boolean;
  error?: {
    title?: string;
    message: string;
    code?: string;
    details?: string;
    onRetry?: () => void;
  } | null;
  title?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}
