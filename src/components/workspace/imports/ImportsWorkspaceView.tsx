import { StatusLabel } from '../StatusLabel';
import { ImportValidationReport } from './ImportValidationReport';
import { WorkbookImportForm } from './WorkbookImportForm';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
} from './formatters';
import type {
  ImportScenarioOption,
  ImportValidationReportData,
} from './types';
import styles from './ImportsWorkspaceView.module.css';

export interface ImportsWorkspaceViewProps {
  report?: ImportValidationReportData | null;
  isLoading?: boolean;
  error?: {
    title?: string;
    message: string;
    code?: string;
    details?: string;
    onRetry?: () => void;
  } | null;
  serviceReady?: boolean;
  scenarioOptions?: readonly ImportScenarioOption[];
  onFileSelect?: (file: File | null) => void;
  onSubmit?: (payload: { scenario: string; file: File }) => void;
}

/**
 * Standalone Imports view pairing the reusable workbook upload form with
 * the validation-report display in a side-by-side desktop composition.
 */
export function ImportsWorkspaceView({
  report = null,
  isLoading = false,
  error = null,
  serviceReady,
  scenarioOptions = DEFAULT_IMPORT_SCENARIO_OPTIONS,
  onFileSelect,
  onSubmit,
}: ImportsWorkspaceViewProps) {
  const isReady = serviceReady ?? Boolean(onSubmit);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Imports</h1>
          <p className={styles.subtitle}>
            Select a scenario, stage a single .xlsx process workbook, and review
            sheet-level validation diagnostics.
          </p>
        </div>
        <StatusLabel
          label={isReady ? 'Import service active' : 'Import service pending'}
          tone={isReady ? 'success' : 'info'}
          size="md"
        />
      </header>

      <div className={styles.twoPane}>
        <div className={styles.formColumn}>
          <WorkbookImportForm
            title="1. Select Scenario & Workbook"
            scenarioOptions={scenarioOptions}
            maxUploadBytes={DEFAULT_MAX_UPLOAD_BYTES}
            serviceReady={isReady}
            onFileSelect={onFileSelect}
            onSubmit={onSubmit}
          />
        </div>

        <div className={styles.reportColumn}>
          <ImportValidationReport
            title="2. Validation Report"
            report={report}
            isLoading={isLoading}
            error={error}
          />
        </div>
      </div>
    </div>
  );
}
