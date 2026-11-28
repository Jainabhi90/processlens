'use client';

import { useState } from 'react';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
  ImportValidationReport,
  WorkbookImportForm,
} from '../imports';
import { StatusLabel } from '../StatusLabel';
import { BenchmarkResultsView } from './BenchmarkResultsView';
import type { BenchmarkWorkspaceViewProps } from './types';
import styles from './BenchmarkWorkspaceView.module.css';

/**
 * Standalone Benchmark Lab workspace view clearly separating workbook setup,
 * dataset/export controls, and prepared benchmark case results.
 */
export function BenchmarkWorkspaceView({
  state = { status: 'empty' },
  dataset = null,
  scenarioOptions = DEFAULT_IMPORT_SCENARIO_OPTIONS,
  defaultScenario,
  maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES,
  importReady = false,
  isSubmitting = false,
  exportReady = false,
  onImportSubmit,
  importReport = null,
  onExportCsv,
  onExportJson,
  getCaseHref,
  className,
}: BenchmarkWorkspaceViewProps) {
  const initialScenario =
    defaultScenario ?? scenarioOptions[0]?.value ?? '';
  const [selectedScenario, setSelectedScenario] =
    useState<string>(initialScenario);

  const selectedOption = scenarioOptions.find(
    (option) => option.value === selectedScenario,
  );
  const selectedScenarioLabel =
    selectedOption?.label ?? (selectedScenario || 'None selected');

  const rootClassName = [styles.page, className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Benchmark</h1>
          <p className={styles.subtitle}>
            Inspect benchmark case paths, elapsed durations, longest waits,
            flags, and data quality.
          </p>
        </div>

        <div className={styles.contextBar}>
          <StatusLabel
            prefix="Scenario:"
            label={selectedScenarioLabel}
            tone="info"
            size="md"
          />
          <StatusLabel
            prefix="Benchmark dataset:"
            label={
              dataset
                ? dataset.datasetId
                  ? `${dataset.label} (${dataset.datasetId})`
                  : dataset.label
                : 'None loaded'
            }
            tone={dataset ? 'success' : 'neutral'}
            size="md"
          />
        </div>
      </header>

      <div className={styles.sections}>
        <section className={styles.sectionBlock} aria-label="Benchmark setup">
          <WorkbookImportForm
            title="Benchmark Workbook Input"
            description="Choose a verified scenario and single .xlsx workbook for benchmark inspection."
            scenarioOptions={scenarioOptions}
            scenario={selectedScenario}
            onScenarioChange={setSelectedScenario}
            maxUploadBytes={maxUploadBytes}
            serviceReady={importReady}
            isSubmitting={isSubmitting}
            onSubmit={onImportSubmit}
            pendingNotice="Import and export are pending until connected to the dataset ingestion and export APIs."
          />
          {importReport ? (
            <ImportValidationReport
              title="Benchmark Import Diagnostics"
              report={importReport}
            />
          ) : null}
        </section>

        <section className={styles.sectionBlock} aria-label="Benchmark results">
          <BenchmarkResultsView
            state={state}
            dataset={dataset}
            selectedScenarioLabel={selectedScenarioLabel}
            exportReady={exportReady}
            onExportCsv={onExportCsv}
            onExportJson={onExportJson}
            getCaseHref={getCaseHref}
          />
        </section>
      </div>
    </div>
  );
}
