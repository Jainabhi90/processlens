'use client';

import type { ChangeEvent, FormEvent } from 'react';
import { useId, useRef, useState } from 'react';
import { ActionPanel } from '../ActionPanel';
import { StatusLabel } from '../StatusLabel';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  formatByteSize,
  validateWorkbookFileSelection,
} from './formatters';
import type { WorkbookImportFormProps } from './types';
import styles from './WorkbookImportForm.module.css';

/**
 * Reusable workbook upload form with a keyboard-accessible scenario selector,
 * single-file .xlsx validation, clear/replace controls, and pending-service guard.
 */
export function WorkbookImportForm({
  scenarioOptions = DEFAULT_IMPORT_SCENARIO_OPTIONS,
  scenario,
  defaultScenario,
  onScenarioChange,
  maxUploadBytes,
  title = 'Upload Process Workbook',
  description = 'Select the process scenario and a single .xlsx workbook to validate and stage.',
  submitLabel = 'Import workbook',
  serviceReady = false,
  isSubmitting = false,
  pendingNotice = 'Import service is pending. Workbook parsing, upload requests, dataset history, and active dataset selection will become available once ingestion is wired up.',
  onFileSelect,
  onSubmit,
  className,
}: WorkbookImportFormProps) {
  const scenarioId = useId();
  const scenarioHelpId = useId();
  const fileInputId = useId();
  const fileHelpId = useId();
  const pendingNoticeId = useId();
  const fileErrorId = useId();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialScenario =
    defaultScenario ?? scenarioOptions[0]?.value ?? '';
  const [uncontrolledScenario, setUncontrolledScenario] =
    useState<string>(initialScenario);
  const selectedScenario =
    scenario !== undefined ? scenario : uncontrolledScenario;

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const activeScenarioOption = scenarioOptions.find(
    (option) => option.value === selectedScenario,
  );

  const handleScenarioChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const nextValue = event.target.value;
    if (scenario === undefined) {
      setUncontrolledScenario(nextValue);
    }
    onScenarioChange?.(nextValue);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      return;
    }

    const validation = validateWorkbookFileSelection(
      { name: file.name, size: file.size },
      { maxUploadBytes },
    );

    if (!validation.valid) {
      setSelectedFile(null);
      setFileError(validation.error);
      event.target.value = '';
      onFileSelect?.(null);
      return;
    }

    setSelectedFile(file);
    setFileError(null);
    onFileSelect?.(file);
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.focus();
    }
    onFileSelect?.(null);
  };

  const handleReplaceFile = () => {
    fileInputRef.current?.click();
  };

  const canSubmit =
    serviceReady &&
    !isSubmitting &&
    selectedFile !== null &&
    selectedScenario.length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || !selectedFile) {
      return;
    }
    onSubmit?.({ scenario: selectedScenario, file: selectedFile });
  };

  const fileDescribedBy = fileError
    ? `${fileHelpId} ${fileErrorId}`
    : fileHelpId;

  return (
    <ActionPanel
      title={title}
      description={description}
      interactive
      status={
        <StatusLabel
          label={serviceReady ? 'Ready' : 'Import pending'}
          tone={serviceReady ? 'success' : 'info'}
          size="sm"
        />
      }
      className={className}
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor={scenarioId} className={styles.label}>
            Scenario
          </label>
          <select
            id={scenarioId}
            className={styles.select}
            value={selectedScenario}
            onChange={handleScenarioChange}
            disabled={scenarioOptions.length === 0 || isSubmitting}
            aria-describedby={scenarioHelpId}
          >
            {scenarioOptions.length === 0 ? (
              <option value="">No scenarios available</option>
            ) : (
              scenarioOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))
            )}
          </select>
          <p id={scenarioHelpId} className={styles.helperText}>
            {activeScenarioOption?.description ??
              'Scenario controls which SOP rules and policies apply during validation.'}
          </p>
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor={fileInputId} className={styles.label}>
              Workbook file (.xlsx)
            </label>
            {maxUploadBytes !== undefined ? (
              <span className={styles.limitHint}>
                Max size: {formatByteSize(maxUploadBytes)}
              </span>
            ) : null}
          </div>

          <div className={styles.dropzone}>
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className={styles.fileInput}
              onChange={handleFileChange}
              aria-describedby={fileDescribedBy}
              aria-invalid={fileError !== null ? true : undefined}
            />
            <p id={fileHelpId} className={styles.helperText}>
              Select a single .xlsx spreadsheet file. Other formats are rejected.
            </p>

            {fileError ? (
              <div
                key={fileError}
                id={fileErrorId}
                className={styles.errorBanner}
                role="alert"
              >
                <div className={styles.errorContent}>
                  <StatusLabel label="Invalid file" tone="danger" size="sm" />
                  <span>{fileError}</span>
                </div>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleClearFile}
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {selectedFile ? (
              <div
                key={`${selectedFile.name}-${selectedFile.size}`}
                className={styles.selectedFileCard}
              >
                <div className={styles.selectedFileInfo}>
                  <div className={styles.selectedFileHeader}>
                    <StatusLabel label="Selected" tone="info" size="sm" />
                    <span className={styles.selectedFileName}>
                      {selectedFile.name}
                    </span>
                  </div>
                  <p className={styles.selectedFileMeta}>
                    Size: {formatByteSize(selectedFile.size)}
                  </p>
                </div>

                <div className={styles.selectedFileActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={handleReplaceFile}
                    disabled={isSubmitting}
                  >
                    Replace file
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={handleClearFile}
                    disabled={isSubmitting}
                  >
                    Clear file
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {!serviceReady ? (
          <div
            id={pendingNoticeId}
            className={styles.pendingBanner}
            role="status"
          >
            <StatusLabel label="Service pending" tone="info" size="sm" />
            <p className={styles.pendingText}>{pendingNotice}</p>
          </div>
        ) : null}

        <div className={styles.submitRow}>
          <button
            type="submit"
            className={styles.submitButton}
            disabled={!canSubmit}
            aria-describedby={!serviceReady ? pendingNoticeId : undefined}
          >
            {isSubmitting ? 'Importing…' : submitLabel}
          </button>
        </div>
      </form>
    </ActionPanel>
  );
}
