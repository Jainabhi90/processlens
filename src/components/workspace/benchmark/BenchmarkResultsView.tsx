import { useId } from 'react';
import Link from 'next/link';
import { AnalysisPanel } from '../AnalysisPanel';
import {
  formatCaseCount,
  formatCaseMinutes,
  formatCaseText,
  formatDataQuality,
  formatElapsedKind,
  getDefaultCaseHref,
} from '../cases';
import { EmptyState } from '../EmptyState';
import { ErrorState } from '../ErrorState';
import { LoadingState } from '../LoadingState';
import { StatusLabel } from '../StatusLabel';
import type { BenchmarkResultsViewProps } from './types';
import styles from './BenchmarkResultsView.module.css';

/**
 * Displays prepared Benchmark Lab case rows (case ID, ordered path, elapsed
 * minutes and kind, longest wait, all flags, and data quality) alongside
 * pending-guarded CSV/JSON export controls.
 */
export function BenchmarkResultsView({
  state,
  dataset = null,
  selectedScenarioLabel,
  exportReady = false,
  exportPendingNotice = 'Import and export are pending until the dataset ingestion and export APIs are connected.',
  onExportCsv,
  onExportJson,
  getCaseHref = getDefaultCaseHref,
  className,
}: BenchmarkResultsViewProps) {
  const exportNoticeId = useId();
  const canExport =
    exportReady && state.status === 'ready' && state.rows.length > 0;

  return (
    <AnalysisPanel
      title="Benchmark Results"
      subtitle="Dataset context, export controls, and prepared benchmark case traces"
      headerMeta={
        <div className={styles.metaRow}>
          {selectedScenarioLabel ? (
            <StatusLabel
              prefix="Scenario:"
              label={selectedScenarioLabel}
              tone="info"
              size="sm"
            />
          ) : null}
          <StatusLabel
            prefix="Dataset:"
            label={
              dataset
                ? dataset.datasetId
                  ? `${dataset.label} (${dataset.datasetId})`
                  : dataset.label
                : 'None loaded'
            }
            tone={dataset ? 'success' : 'neutral'}
            size="sm"
          />
          {state.status === 'ready' ? (
            <StatusLabel
              label={`${formatCaseCount(state.rows.length)} ${
                state.rows.length === 1 ? 'row' : 'rows'
              }`}
              tone="info"
              size="sm"
            />
          ) : null}
        </div>
      }
      headerActions={
        <div className={styles.exportControls}>
          <button
            type="button"
            className={styles.exportButton}
            disabled={!canExport}
            aria-describedby={!exportReady ? exportNoticeId : undefined}
            onClick={onExportCsv}
          >
            Download CSV
          </button>
          <button
            type="button"
            className={styles.exportButton}
            disabled={!canExport}
            aria-describedby={!exportReady ? exportNoticeId : undefined}
            onClick={onExportJson}
          >
            Download JSON
          </button>
        </div>
      }
      flushBody
      className={className}
    >
      {!exportReady ? (
        <div className={styles.pendingStrip}>
          <div
            id={exportNoticeId}
            className={styles.pendingBanner}
            role="status"
          >
            <StatusLabel label="Export pending" tone="info" size="sm" />
            <p className={styles.pendingText}>{exportPendingNotice}</p>
          </div>
        </div>
      ) : null}

      <div className={styles.bodyContent}>
        {state.status === 'empty' ? (
          <div className={styles.paddedState}>
            <EmptyState
              statusLabel="Awaiting benchmark run"
              title={state.title ?? 'No benchmark results yet'}
              description={
                state.description ??
                'Import and export are pending until connected to the dataset APIs. Prepared case paths, elapsed durations, longest waits, flags, and data quality will appear here.'
              }
            />
          </div>
        ) : null}

        {state.status === 'loading' ? (
          <div className={styles.paddedState}>
            <LoadingState
              variant="panel"
              label={state.label ?? 'Loading benchmark results…'}
              description={
                state.description ??
                'Preparing case paths, elapsed measurements, longest waits, and quality flags.'
              }
              rows={4}
            />
          </div>
        ) : null}

        {state.status === 'error' ? (
          <div className={styles.paddedState}>
            <ErrorState
              title={state.title ?? 'Unable to load benchmark results'}
              message={state.message}
              code={state.code}
              details={state.details}
              onRetry={state.onRetry}
            />
          </div>
        ) : null}

        {state.status === 'ready' ? (
          state.rows.length === 0 ? (
            <div className={styles.paddedState}>
              <EmptyState
                statusLabel="0 rows"
                title="0 benchmark rows in this prepared dataset"
                description="No case results were returned for this benchmark dataset."
              />
            </div>
          ) : (
            <ul className={styles.rowList}>
              {state.rows.map((row) => {
                const elapsedKindMeta = formatElapsedKind(row.elapsedKind);
                const qualityMeta = formatDataQuality(row.dataQuality);
                const longestWait = row.longestWait;

                return (
                  <li key={row.caseId} className={styles.rowCard}>
                    <div className={styles.rowHeader}>
                      <Link
                        href={getCaseHref(row.caseId)}
                        className={styles.caseLink}
                      >
                        Case {formatCaseText(row.caseId)}
                      </Link>

                      <div className={styles.badgeGroup}>
                        <StatusLabel
                          prefix="Elapsed:"
                          label={elapsedKindMeta.label}
                          tone={elapsedKindMeta.tone}
                          size="sm"
                        />
                        <StatusLabel
                          prefix="Quality:"
                          label={qualityMeta.label}
                          tone={qualityMeta.tone}
                          size="sm"
                        />
                      </div>
                    </div>

                    <div className={styles.fieldBlock}>
                      <p className={styles.fieldLabel}>Ordered Path</p>
                      {row.path.length === 0 ? (
                        <p className={styles.mutedNote}>0 steps supplied.</p>
                      ) : (
                        <ol className={styles.pathList}>
                          {row.path.map((step, index) => (
                            <li
                              key={`${row.caseId}-step-${index}-${step}`}
                              className={styles.pathStep}
                            >
                              <span className={styles.pathIndex}>
                                {index + 1}
                              </span>
                              <span>{formatCaseText(step)}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>

                    <dl className={styles.metricsGrid}>
                      <div className={styles.metricPair}>
                        <dt className={styles.fieldLabel}>Elapsed Time</dt>
                        <dd className={styles.metricValue}>
                          {formatCaseMinutes(row.elapsedMin)} (
                          {elapsedKindMeta.label})
                        </dd>
                      </div>

                      <div className={styles.metricPair}>
                        <dt className={styles.fieldLabel}>Longest Wait</dt>
                        <dd className={styles.metricValue}>
                          {longestWait
                            ? `${formatCaseMinutes(
                                longestWait.minutes,
                              )} — ${formatCaseText(
                                longestWait.activity,
                              )} (${formatCaseText(longestWait.stepKey)})`
                            : 'Unknown'}
                        </dd>
                      </div>

                      <div className={styles.metricPair}>
                        <dt className={styles.fieldLabel}>Flags</dt>
                        <dd className={styles.metricValue}>
                          <div className={styles.badgeGroup}>
                            {row.flags.length === 0 ? (
                              <StatusLabel
                                label="0 flags"
                                tone="neutral"
                                size="sm"
                              />
                            ) : (
                              row.flags.map((flag, flagIndex) => (
                                <StatusLabel
                                  key={`${row.caseId}-flag-${flagIndex}-${flag}`}
                                  label={formatCaseText(flag)}
                                  tone="warning"
                                  size="sm"
                                />
                              ))
                            )}
                          </div>
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}
      </div>
    </AnalysisPanel>
  );
}
