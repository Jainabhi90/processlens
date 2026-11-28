import Link from 'next/link';
import { EmptyState } from '../EmptyState';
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
 * Responsive Case List view displaying prepared CaseResult rows or honest
 * empty, loading, and error states without search, filtering, or pagination.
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
        <StatusLabel
          label={headerStatus.label}
          tone={headerStatus.tone}
          size="md"
        />
      </header>

      {state.status === 'empty' ? (
        <EmptyState
          statusLabel="Awaiting import"
          title={state.title ?? 'No cases available yet'}
          description={
            state.description ??
            'Import a process event log workbook on the Imports page to inspect reconstructed cases, elapsed times, and flags.'
          }
          action={{ label: 'Go to Imports', href: importHref }}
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
          <EmptyState
            statusLabel="0 cases"
            title="0 cases in this prepared view"
            description="No case records were returned for this prepared list."
            action={{ label: 'Go to Imports', href: importHref }}
          />
        ) : (
          <section className={styles.listContainer} aria-label="Case list">
            <div className={styles.listHeader} aria-hidden="true">
              <span>Case ID</span>
              <span>Status</span>
              <span>Route</span>
              <span>Elapsed Time</span>
              <span>Flags</span>
            </div>

            <ul className={styles.rowList}>
              {state.rows.map((row) => {
                const statusMeta = formatCaseStatus(row.status);
                const elapsedKindMeta = formatElapsedKind(row.elapsedKind);

                return (
                  <li key={row.caseId} className={styles.rowCard}>
                    <div className={styles.cellGroup}>
                      <span className={styles.cellLabel}>Case ID</span>
                      <Link
                        href={getCaseHref(row.caseId)}
                        className={styles.caseLink}
                      >
                        {formatCaseText(row.caseId)}
                      </Link>
                    </div>

                    <div className={styles.cellGroup}>
                      <span className={styles.cellLabel}>Status</span>
                      <div>
                        <StatusLabel
                          label={statusMeta.label}
                          tone={statusMeta.tone}
                          size="sm"
                        />
                      </div>
                    </div>

                    <div className={styles.cellGroup}>
                      <span className={styles.cellLabel}>Route</span>
                      <p className={styles.routeValue}>
                        {formatCaseText(row.route)}
                      </p>
                    </div>

                    <div className={styles.cellGroup}>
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
                    </div>

                    <div className={styles.cellGroup}>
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
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )
      ) : null}
    </div>
  );
}
