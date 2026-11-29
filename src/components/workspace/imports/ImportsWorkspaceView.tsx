'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WorkbookGuide } from '../onboarding/WorkbookGuide';
import actions from '../ActionControl.module.css';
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
  const router = useRouter();
  const workspace = useOptionalWorkspaceDataset();
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [serviceReady, setServiceReady] = useState<boolean | null>(null);
  const [maxUploadBytes, setMaxUploadBytes] = useState(DEFAULT_MAX_UPLOAD_BYTES);
  const [directUpload, setDirectUpload] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [report, setReport] = useState<ImportValidationReportData | null>(
    initialReport,
  );
  const [uploadError, setUploadError] =
    useState<ImportValidationReportProps['error']>(null);

  const errorRef = useRef<HTMLElement | null>(null);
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
          setDirectUpload(body.data?.directUpload === true);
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
  }, [connectionAttempt]);

  useEffect(() => {
    if (report?.datasetId && workspace?.status === 'ready' && workspace.activeDatasetId === report.datasetId) {
      router.push('/');
    }
  }, [report?.datasetId, workspace?.status, workspace?.activeDatasetId, router]);

  useEffect(() => {
    if (uploadError || report?.status === 'rejected') errorRef.current?.focus();
  }, [uploadError, report]);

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
          directUpload,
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
    [workspace, directUpload],
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Analyze your process</h1>
          <p className={styles.subtitle}>Upload your event log. Find delays, inspect cases and test improvements.</p>
        </div>
      </header>
      <ol className={styles.steps} aria-label="Import steps">
        <li><span>1</span> Choose workbook</li><li aria-current={isSubmitting ? 'step' : undefined}><span>2</span> Import & analyze</li><li><span>3</span> Explore results</li>
      </ol>
      <WorkbookImportForm
        title="Import your workbook"
        scenarioOptions={DEFAULT_IMPORT_SCENARIO_OPTIONS}
        maxUploadBytes={maxUploadBytes}
        serviceReady={serviceReady === true}
        checkingConnection={serviceReady === null}
        onFileSelect={() => { setReport(null); setUploadError(null); }}
        pendingNotice={serviceReady === null ? 'Checking the workspace connection…' : 'Cannot connect to your workspace. Retry below. Your selected file is still here.'}
        onRetryConnection={() => { setServiceReady(null); setConnectionAttempt(value => value + 1); }}
        isSubmitting={isSubmitting}
        onSubmit={handleSubmit}
      />
      {report?.datasetId ? <div className={styles.successActions} role="status">
        <strong>Imported {report.counts.cases ?? 'your'} cases. Opening your results…</strong>
        {workspace?.status === 'error' ? <button type="button" onClick={() => workspace.refreshDatasets(report.datasetId)}>Retry opening results</button> : null}
        {workspace?.activeDatasetId === report.datasetId ? <Link className={actions.actionPrimary} href="/">Open results</Link> : null}
      </div> : null}
      {uploadError || report?.status === 'rejected' ? <section ref={errorRef} tabIndex={-1} className={styles.problem} role="alert">
        <h2>{uploadError ? 'Your file could not be imported' : 'This workbook needs a few changes'}</h2>
        <p>{uploadError?.message ?? 'Use the event-log template below. The report identifies the sheets and rows to fix.'}</p>
        {report?.issues?.length ? <ul>{report.issues.slice(0, 5).map((issue, index) => <li key={index}>{issue.reason}</li>)}</ul> : null}
        <a className={actions.actionSecondary} href="/api/v1/examples/template" download>Download the correct template</a>
        {report ? <details className={styles.details}><summary>Full validation report</summary><ImportValidationReport report={report} /></details> : null}
      </section> : null}
      <WorkbookGuide accountMode={directUpload} />
      {report && report.status !== 'rejected' ? <details className={styles.details}><summary>View import quality report</summary><ImportValidationReport report={report} /></details> : null}
    </div>
  );
}
