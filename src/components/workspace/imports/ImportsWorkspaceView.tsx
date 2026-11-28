'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { WorkbookGuide } from '../onboarding/WorkbookGuide';
import actions from '../ActionControl.module.css';
import { StatusLabel } from '../StatusLabel';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { ImportValidationReport } from './ImportValidationReport';
import { WorkbookImportForm } from './WorkbookImportForm';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
  uploadWorkbookToApi,
} from './formatters';
import type {
  ImportValidationReportData,
  ImportValidationReportProps,
} from './types';
import styles from './ImportsWorkspaceView.module.css';

export interface ImportsWorkspaceViewProps {
  report?: ImportValidationReportData | null;
}

/**
 * Standalone Imports view pairing the live workbook upload form with
 * the validation-report display and workspace dataset history refresh.
 */
export function ImportsWorkspaceView({
  report: initialReport = null,
}: ImportsWorkspaceViewProps) {
  const workspace = useOptionalWorkspaceDataset();
  const [serviceReady, setServiceReady] = useState<boolean | null>(null);
  const [maxUploadBytes, setMaxUploadBytes] = useState(DEFAULT_MAX_UPLOAD_BYTES);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [report, setReport] = useState<ImportValidationReportData | null>(
    initialReport,
  );
  const [uploadError, setUploadError] =
    useState<ImportValidationReportProps['error']>(null);

  const submittingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = await res.json();
        if (!controller.signal.aborted) {
          setServiceReady(res.ok);
          if (typeof body.data?.maxUploadBytes === 'number') setMaxUploadBytes(body.data.maxUploadBytes);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServiceReady(false);
        }
      });

    return () => {
      controller.abort();
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleSubmit = useCallback(
    async (payload: { scenario: string; file: File }) => {
      if (submittingRef.current) {
        return;
      }
      submittingRef.current = true;
      setIsSubmitting(true);
      setUploadError(null);

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const outcome = await uploadWorkbookToApi(
          payload,
          fetch,
          controller.signal,
        );
        if (controller.signal.aborted) {
          return;
        }

        if (outcome.kind === 'accepted') {
          setReport(outcome.report);
          setUploadError(null);
          if (workspace) {
            await workspace.refreshDatasets(
              outcome.report.datasetId ?? undefined,
            );
          }
          return;
        }

        if (outcome.kind === 'rejected') {
          setReport(outcome.report);
          setUploadError(null);
          return;
        }

        setReport(null);
        setUploadError({
          title: 'Workbook upload failed',
          code: outcome.code,
          message: outcome.message,
        });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          return;
        }
        setReport(null);
        setUploadError({
          title: 'Workbook upload failed',
          code: 'INTERNAL_FAILURE',
          message: 'Import service encountered an unexpected error.',
        });
      } finally {
        submittingRef.current = false;
        if (!controller.signal.aborted) {
          setIsSubmitting(false);
        }
      }
    },
    [workspace],
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Imports</h1>
          <p className={styles.subtitle}>
            Bring your event log into ProcessLens. Validate the source, then investigate where work slows down.
          </p>
        </div>
        <StatusLabel
          label={serviceReady === null ? 'Checking import service…' : serviceReady ? 'Import service ready' : 'Import service unavailable'}
          tone={serviceReady === null ? 'info' : serviceReady ? 'success' : 'warning'}
          size="md"
        />
      </header>

      <WorkbookGuide />
      {report?.datasetId ? <div className={styles.successActions}><Link className={actions.actionPrimary} href="/">Open overview</Link><Link className={actions.actionSecondary} href="/cases">Investigate cases</Link></div> : null}
      <div className={styles.twoPane}>
        <div className={styles.formColumn}>
          <WorkbookImportForm
            title="Import your workbook"
            scenarioOptions={DEFAULT_IMPORT_SCENARIO_OPTIONS}
            maxUploadBytes={maxUploadBytes}
            serviceReady={serviceReady === true}
            pendingNotice={serviceReady === null ? "Checking the workspace connection…" : "Your workspace could not be reached. Refresh this page to try again. Your workbook has not been uploaded."}
            isSubmitting={isSubmitting}
            onSubmit={handleSubmit}
          />
        </div>

        <div className={styles.reportColumn}>
          <ImportValidationReport
            title="Validation report"
            report={report}
            isLoading={isSubmitting}
            error={uploadError}
            emptyDescription="Validation status, disposition counts, and sheet-level issues will appear here after an .xlsx workbook is submitted."
          />
        </div>
      </div>
    </div>
  );
}
