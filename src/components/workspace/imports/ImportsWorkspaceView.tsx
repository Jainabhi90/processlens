import { StatusLabel } from '../StatusLabel';
import { ImportValidationReport } from './ImportValidationReport';
import { WorkbookImportForm } from './WorkbookImportForm';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
} from './formatters';
import type { ImportValidationReportData } from './types';
import styles from './ImportsWorkspaceView.module.css';

export interface ImportsWorkspaceViewProps {
  report?: ImportValidationReportData | null;
}

/**
 * Standalone Imports view pairing the reusable workbook upload form with
 * the validation-report display.
 */
export function ImportsWorkspaceView({
  report = null,
}: ImportsWorkspaceViewProps) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Imports</h1>
          <p className={styles.subtitle}>
            Stage a single .xlsx process workbook and review sheet-level
            validation diagnostics.
          </p>
        </div>
        <StatusLabel label="Import service pending" tone="info" size="md" />
      </header>

      <WorkbookImportForm
        title="1. Select Scenario & Workbook"
        scenarioOptions={DEFAULT_IMPORT_SCENARIO_OPTIONS}
        maxUploadBytes={DEFAULT_MAX_UPLOAD_BYTES}
        serviceReady={false}
      />

      <ImportValidationReport
        title="2. Validation Report"
        report={report}
      />
    </div>
  );
}
