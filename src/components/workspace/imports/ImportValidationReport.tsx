import { useId } from 'react';
import { EmptyState } from '../EmptyState';
import { ErrorState } from '../ErrorState';
import { KpiCard } from '../KpiCard';
import { LoadingState } from '../LoadingState';
import { StatusLabel, type StatusTone } from '../StatusLabel';
import {
  formatImportCount,
  formatImportRow,
  formatImportText,
} from './formatters';
import type {
  ImportValidationIssueItem,
  ImportValidationReportProps,
  ImportValidationStatus,
} from './types';
import styles from './ImportValidationReport.module.css';

function getReportStatusMeta(status: ImportValidationStatus): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case 'ready':
      return { label: 'Ready', tone: 'success' };
    case 'partial':
      return { label: 'Partial', tone: 'warning' };
    case 'invalid':
      return { label: 'Invalid', tone: 'danger' };
    case 'pending':
      return { label: 'Pending', tone: 'info' };
    case 'unknown':
      return { label: 'Unknown', tone: 'neutral' };
  }
}

function getIssueSeverityMeta(
  severity: ImportValidationIssueItem['severity'],
): { label: string; tone: StatusTone } {
  if (severity === 'error') {
    return { label: 'Error', tone: 'danger' };
  }
  if (severity === 'warning') {
    return { label: 'Warning', tone: 'warning' };
  }
  return { label: 'Issue', tone: 'neutral' };
}

/**
 * Displays prepared workbook validation status, row/issue counts, and itemized
 * sheet/row/reason diagnostics while preserving 0 as "0" and null as "Unknown".
 */
export function ImportValidationReport({
  report,
  isLoading = false,
  error = null,
  title = 'Validation Report',
  emptyTitle = 'No validation report yet',
  emptyDescription = 'Validation status, row counts, and sheet-level issues will appear here after an .xlsx workbook is submitted once the import service is wired up.',
  className,
}: ImportValidationReportProps) {
  const headingId = useId();
  const rootClassName = [styles.section, className].filter(Boolean).join(' ');

  if (isLoading) {
    return (
      <LoadingState
        variant="panel"
        label="Validating workbook…"
        description="Preparing validation counts and sheet diagnostics."
        rows={4}
        className={className}
      />
    );
  }

  if (error) {
    return (
      <ErrorState
        title={error.title ?? 'Unable to load validation report'}
        message={error.message}
        code={error.code}
        details={error.details}
        onRetry={error.onRetry}
        className={className}
      />
    );
  }

  if (report === null) {
    return (
      <EmptyState
        statusLabel="Awaiting workbook"
        title={emptyTitle}
        description={emptyDescription}
        className={className}
      />
    );
  }

  const statusMeta = getReportStatusMeta(report.status);
  const { counts, issues } = report;

  return (
    <section className={rootClassName} aria-labelledby={headingId}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h2 id={headingId} className={styles.title}>
            {title}
          </h2>
          {report.fileName !== undefined || report.scenario !== undefined ? (
            <p className={styles.metaText}>
              Workbook: {formatImportText(report.fileName)} · Scenario:{' '}
              {formatImportText(report.scenario)}
            </p>
          ) : null}
        </div>
        <StatusLabel
          label={statusMeta.label}
          tone={statusMeta.tone}
          size="md"
        />
      </div>

      <div className={styles.countsGrid}>
        <KpiCard
          label="Total Rows"
          value={formatImportCount(counts.totalRows)}
          accent="navy"
        />
        {counts.validRows !== undefined ? (
          <KpiCard
            label="Valid Rows"
            value={formatImportCount(counts.validRows)}
            accent="teal"
          />
        ) : null}
        <KpiCard
          label="Warnings"
          value={formatImportCount(counts.warnings)}
          accent="neutral"
        />
        <KpiCard
          label="Errors"
          value={formatImportCount(counts.errors)}
          accent={
            counts.errors !== null && counts.errors > 0 ? 'navy' : 'teal'
          }
        />
      </div>

      <div className={styles.issuesBlock}>
        <div className={styles.issuesHeader}>
          <h3 className={styles.issuesTitle}>Validation Issues</h3>
          <StatusLabel
            label={
              issues === null
                ? 'Unknown'
                : `${formatImportCount(issues.length)} ${
                    issues.length === 1 ? 'issue' : 'issues'
                  }`
            }
            tone={
              issues === null
                ? 'neutral'
                : issues.length === 0
                  ? 'success'
                  : 'warning'
            }
            size="sm"
          />
        </div>

        {issues === null ? (
          <p className={styles.mutedNote}>
            Issues: Unknown. No issue list was included in this validation
            report.
          </p>
        ) : issues.length === 0 ? (
          <p className={styles.mutedNote}>
            0 issues reported for this workbook.
          </p>
        ) : (
          <ul className={styles.issueList}>
            {issues.map((issue, index) => {
              const severityMeta = getIssueSeverityMeta(issue.severity);
              const key = issue.id ?? `issue-${index}`;

              return (
                <li key={key} className={styles.issueItem}>
                  <div className={styles.issueTop}>
                    <StatusLabel
                      label={severityMeta.label}
                      tone={severityMeta.tone}
                      size="sm"
                    />
                    <div className={styles.issueLocation}>
                      <span>
                        Sheet:{' '}
                        <strong className={styles.issueLocationStrong}>
                          {formatImportText(issue.sheet)}
                        </strong>
                      </span>
                      <span>
                        Row:{' '}
                        <strong className={styles.issueLocationStrong}>
                          {formatImportRow(issue.row)}
                        </strong>
                      </span>
                    </div>
                    {issue.code ? (
                      <span className={styles.issueCode}>{issue.code}</span>
                    ) : null}
                  </div>
                  <p className={styles.issueReason}>
                    Reason: {formatImportText(issue.reason)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
