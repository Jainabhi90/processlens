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
        label: 'Unavailable',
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
  controls,
  importHref = '/imports',
  getCaseHref = getDefaultCaseHref,
  className,
}: CaseListViewProps) {
  const headerStatus = getHeaderStatus(state);
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');
  const totalCount =
    state.status === 'ready'
      ? (state.total ?? state.rows.length)
      : undefined;
  const currentPage =
    state.status === 'ready' ? (state.page ?? controls?.query.page ?? 1) : 1;
  const currentPageSize =
    state.status === 'ready'
      ? (state.pageSize ?? controls?.query.pageSize ?? 25)
      : 25;
  const totalPages =
    totalCount !== undefined
      ? Math.max(1, Math.ceil(totalCount / Math.max(1, currentPageSize)))
      : 1;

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

      {controls ? (
        <section className={styles.filterBar} aria-label="Case filters">
          <div className={styles.filterField}>
            <label htmlFor="case-filter-q" className={styles.filterLabel}>
              Search Case ID
            </label>
            <input
              id="case-filter-q"
              type="search"
              className={styles.filterInput}
              placeholder="Search case ID…"
              value={controls.query.q ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ q: e.target.value || undefined })
              }
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="case-filter-status" className={styles.filterLabel}>
              Status
            </label>
            <select
              id="case-filter-status"
              className={styles.filterSelect}
              value={controls.query.status ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ status: e.target.value || undefined })
              }
            >
              <option value="">All statuses</option>
              <option value="Completed">Completed</option>
              <option value="In progress">In progress</option>
              <option value="Unknown">Unknown</option>
            </select>
          </div>

          <details className={styles.advancedFilters}><summary>More filters</summary><div className={styles.filterBar}>          <div className={styles.filterField}>
            <label htmlFor="case-filter-priority" className={styles.filterLabel}>
              Priority
            </label>
            <input
              id="case-filter-priority"
              type="text"
              className={styles.filterInput}
              placeholder="e.g. High"
              value={controls.query.priority ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ priority: e.target.value || undefined })
              }
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="case-filter-complexity" className={styles.filterLabel}>
              Complexity
            </label>
            <input
              id="case-filter-complexity"
              type="text"
              className={styles.filterInput}
              placeholder="e.g. Low"
              value={controls.query.complexity ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ complexity: e.target.value || undefined })
              }
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="case-filter-site" className={styles.filterLabel}>
              Site
            </label>
            <input
              id="case-filter-site"
              type="text"
              className={styles.filterInput}
              placeholder="e.g. Oslo"
              value={controls.query.site ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ site: e.target.value || undefined })
              }
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="case-filter-channel" className={styles.filterLabel}>
              Channel
            </label>
            <input
              id="case-filter-channel"
              type="text"
              className={styles.filterInput}
              placeholder="e.g. Web"
              value={controls.query.channel ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ channel: e.target.value || undefined })
              }
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="case-filter-variant" className={styles.filterLabel}>
              Variant (JSON path)
            </label>
            <input
              id="case-filter-variant"
              type="text"
              className={styles.filterInput}
              placeholder='e.g. ["Intake Review"]'
              value={controls.query.variant ?? ''}
              onChange={(e) =>
                controls.onQueryChange({ variant: e.target.value || undefined })
              }
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="case-filter-pagesize" className={styles.filterLabel}>
              Per page
            </label>
            <select
              id="case-filter-pagesize"
              className={styles.filterSelect}
              value={String(controls.query.pageSize)}
              onChange={(e) =>
                controls.onQueryChange({
                  pageSize: Number(e.target.value),
                })
              }
            >
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>

          </div></details>
          <div className={styles.filterActions}>
            <button
              type="button"
              className={styles.resetButton}
              onClick={controls.onResetFilters}
            >
              Reset filters
            </button>
          </div>
        </section>
      ) : null}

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
                label={`${formatCaseCount(totalCount)} ${
                  totalCount === 1 ? 'case' : 'cases'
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

            {controls ? (
              <nav className={styles.paginationBar} aria-label="Case pagination">
                <span className={styles.paginationSummary}>
                  Page {formatCaseCount(currentPage)} of{' '}
                  {formatCaseCount(totalPages)} ·{' '}
                  {formatCaseCount(totalCount)} total
                </span>
                <div className={styles.paginationButtons}>
                  <button
                    type="button"
                    className={styles.pageButton}
                    disabled={currentPage <= 1}
                    onClick={() => controls.onPageChange(currentPage - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className={styles.pageButton}
                    disabled={currentPage >= totalPages}
                    onClick={() => controls.onPageChange(currentPage + 1)}
                  >
                    Next
                  </button>
                </div>
              </nav>
            ) : null}
          </AnalysisPanel>
        )
      ) : null}
    </div>
  );
}
