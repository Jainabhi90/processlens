import Link from 'next/link';
import { ActionPanel } from '../ActionPanel';
import { AnalysisPanel } from '../AnalysisPanel';
import { ErrorState } from '../ErrorState';
import { LoadingState } from '../LoadingState';
import { StatusLabel, type StatusTone } from '../StatusLabel';
import {
  formatCaseCount,
  formatCaseMinutes,
  formatCaseStatus,
  formatCaseText,
  formatElapsedKind,
  getDefaultCaseHref,
} from './formatters';
import type { CaseListViewProps } from './types';
import styles from './CaseListView.module.css';

function getHeaderStatus(state: CaseListViewProps['state']): {
  label: string;
  tone: StatusTone;
} {
  switch (state.status) {
    case 'empty':
      return { label: 'No dataset loaded', tone: 'neutral' };
    case 'loading':
      return { label: 'Loading', tone: 'info' };
    case 'error':
      return {
        label: state.code ? `Error: ${state.code}` : 'Error',
        tone: 'danger',
      };
    case 'ready':
      return {
        label:
          state.datasetLabel?.trim() ||
          `${formatCaseCount(state.rows.length)} ${
            state.rows.length === 1 ? 'case' : 'cases'
          }`,
        tone: 'info',
      };
  }
}

/**
 * Responsive Case Explorer view rendering a semantic case ledger table on
 * tablet/desktop and stacked cards on narrow screens, with honest empty,
 * loading, and error states.
 */
export function CaseListView({
  state,
  importHref = '/imports',
  getCaseHref = getDefaultCaseHref,
  className,
}: CaseListViewProps) {
  const headerStatus = getHeaderStatus(state);
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Cases</h1>
          <p className={styles.subtitle}>
            Reconstructed process cases with status, route, elapsed duration,
            and conformance flags.
          </p>
        </div>

        <div className={styles.headerActions}>
          <StatusLabel
            label={headerStatus.label}
            tone={headerStatus.tone}
            size="md"
          />
        </div>
      </header>

      {state.status === 'empty' ? (
        <ActionPanel
          tone="hero"
          eyebrow="Case Reconstruction"
          title={state.title ?? 'No cases available yet'}
          description={
            state.description ??
            'Import a process event log workbook on the Imports page to inspect reconstructed cases, elapsed times, and flags.'
          }
          status={<StatusLabel label="Awaiting import" tone="neutral" />}
          primaryAction={{ label: 'Go to Imports', href: importHref }}
        />
      ) : null}

      {state.status === 'loading' ? (
        <LoadingState
          variant="panel"
          label={state.label ?? 'Loading cases…'}
          description={
            state.description ??
            'Preparing case statuses, elapsed measurements, and flags.'
          }
          rows={5}
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title={state.title ?? 'Unable to load cases'}
          message={state.message}
          code={state.code}
          details={state.details}
          onRetry={state.onRetry}
          action={{ label: 'Go to Imports', href: importHref }}
        />
      ) : null}

      {state.status === 'ready' ? (
        state.rows.length === 0 ? (
          <ActionPanel
            title="0 cases in this prepared view"
            description="No case records were returned for this prepared list."
            status={<StatusLabel label="0 cases" tone="neutral" />}
            primaryAction={{ label: 'Go to Imports', href: importHref }}
          />
        ) : (
          <AnalysisPanel
            title="Case Ledger"
            subtitle="Select a Case ID to inspect ordered IST activity evidence and conformance paths."
            headerMeta={
              <StatusLabel
                label={`${formatCaseCount(state.rows.length)} ${
                  state.rows.length === 1 ? 'case' : 'cases'
                }`}
                tone="info"
                size="sm"
              />
            }
            flushBody
          >
            <div className={styles.tableWrap}>
              <table className={styles.table} aria-label="Case list">
                <thead className={styles.thead}>
                  <tr>
                    <th scope="col" className={styles.th}>
                      Case ID
                    </th>
                    <th scope="col" className={styles.th}>
                      Status
                    </th>
                    <th scope="col" className={styles.th}>
                      Route
                    </th>
                    <th scope="col" className={styles.th}>
                      Elapsed Time
                    </th>
                    <th scope="col" className={styles.th}>
                      Flags
                    </th>
                  </tr>
                </thead>
                <tbody className={styles.tbody}>
                  {state.rows.map((row) => {
                    const statusMeta = formatCaseStatus(row.status);
                    const elapsedKindMeta = formatElapsedKind(row.elapsedKind);

                    return (
                      <tr key={row.caseId} className={styles.tr}>
                        <td className={`${styles.td} ${styles.tdId}`}>
                          <span className={styles.cellLabel}>Case ID</span>
                          <Link
                            href={getCaseHref(row.caseId)}
                            className={styles.caseLink}
                          >
                            {formatCaseText(row.caseId)}
                          </Link>
                        </td>

                        <td className={styles.td}>
                          <span className={styles.cellLabel}>Status</span>
                          <StatusLabel
                            label={statusMeta.label}
                            tone={statusMeta.tone}
                            size="sm"
                          />
                        </td>

                        <td className={`${styles.td} ${styles.tdRoute}`}>
                          <span className={styles.cellLabel}>Route</span>
                          <span className={styles.routeValue}>
                            {formatCaseText(row.route)}
                          </span>
                        </td>

                        <td className={`${styles.td} ${styles.tdElapsed}`}>
                          <span className={styles.cellLabel}>Elapsed Time</span>
                          <div className={styles.elapsedPair}>
                            <span className={styles.elapsedValue}>
                              {formatCaseMinutes(row.elapsedMin)}
                            </span>
                            <StatusLabel
                              label={elapsedKindMeta.label}
                              tone={elapsedKindMeta.tone}
                              size="sm"
                            />
                          </div>
                        </td>

                        <td className={styles.td}>
                          <span className={styles.cellLabel}>Flags</span>
                          <div className={styles.flagsList}>
                            {row.flags.length === 0 ? (
                              <StatusLabel
                                label="0 flags"
                                tone="neutral"
                                size="sm"
                              />
                            ) : (
                              row.flags.map((flag, index) => (
                                <StatusLabel
                                  key={`${row.caseId}-flag-${index}-${flag}`}
                                  label={formatCaseText(flag)}
                                  tone="warning"
                                  size="sm"
                                />
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </AnalysisPanel>
        )
      ) : null}
    </div>
  );
}
