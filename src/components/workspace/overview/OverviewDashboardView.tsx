import { useId } from 'react';
import { EmptyState } from '../EmptyState';
import { ErrorState } from '../ErrorState';
import { KpiCard } from '../KpiCard';
import { LoadingState } from '../LoadingState';
import { StatusLabel, type StatusTone } from '../StatusLabel';
import {
  formatOverviewCount,
  formatOverviewMinutes,
  formatOverviewNumber,
  formatOverviewPercent,
  formatOverviewText,
} from './formatters';
import type {
  OverviewDashboardViewProps,
  OverviewMetricsData,
} from './types';
import styles from './OverviewDashboardView.module.css';

function getHeaderStatus(state: OverviewDashboardViewProps['state']): {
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
        label: state.data.datasetLabel?.trim() || 'Dataset summary',
        tone: 'info',
      };
  }
}

function getMandatoryGapStatus(mandatoryGaps: number | null): {
  label: string;
  tone: StatusTone;
} {
  if (mandatoryGaps === null || !Number.isFinite(mandatoryGaps)) {
    return { label: 'Unknown', tone: 'neutral' };
  }
  if (mandatoryGaps === 0) {
    return { label: '0 gaps', tone: 'success' };
  }
  return {
    label: `${formatOverviewCount(mandatoryGaps)} ${
      mandatoryGaps === 1 ? 'gap' : 'gaps'
    }`,
    tone: 'warning',
  };
}

function PopulatedOverview({ data }: { data: OverviewMetricsData }) {
  const kpiHeadingId = useId();
  const bottleneckHeadingId = useId();
  const variantsHeadingId = useId();

  const mandatoryGapStatus = getMandatoryGapStatus(data.mandatoryGaps);
  const bottleneck = data.leadingBottleneck;
  const variants = data.topVariants;

  return (
    <>
      <section aria-labelledby={kpiHeadingId}>
        <h2 id={kpiHeadingId} className={styles.sectionHeading}>
          Key metrics
        </h2>
        <div className={styles.kpiGrid}>
          <KpiCard
            label="Total Cases"
            value={formatOverviewCount(data.totalCases)}
            subtitle="Cases in prepared dataset"
            accent="navy"
          />
          <KpiCard
            label="Completed Cases"
            value={formatOverviewCount(data.completedCases)}
            subtitle="Cases with terminal completion"
            accent="teal"
          />
          <KpiCard
            label="Incomplete Cases"
            value={formatOverviewCount(data.incompleteCases)}
            subtitle="In-progress or open cases"
            accent="neutral"
          />
          <KpiCard
            label="Mandatory Gaps"
            value={formatOverviewCount(data.mandatoryGaps)}
            subtitle="Observed mandatory SOP omissions"
            status={mandatoryGapStatus}
            accent={
              data.mandatoryGaps !== null && data.mandatoryGaps > 0
                ? 'navy'
                : 'teal'
            }
          />
          <KpiCard
            label="Median Elapsed Time (min)"
            value={formatOverviewNumber(data.medianElapsedMin)}
            subtitle="Prepared duration in minutes"
            accent="teal"
          />
        </div>
      </section>

      <div className={styles.detailGrid}>
        <section
          className={styles.panel}
          aria-labelledby={bottleneckHeadingId}
        >
          <div className={styles.panelHeader}>
            <h2 id={bottleneckHeadingId} className={styles.panelTitle}>
              Leading Bottleneck
            </h2>
            <StatusLabel
              label={bottleneck ? 'Identified' : 'Unknown'}
              tone={bottleneck ? 'warning' : 'neutral'}
            />
          </div>

          {bottleneck === null ? (
            <div className={styles.bottleneckBox}>
              <p className={styles.bottleneckActivity}>Unknown</p>
              <p className={styles.panelMutedNote}>
                No leading bottleneck has been prepared for this summary.
              </p>
            </div>
          ) : (
            <div className={styles.bottleneckBox}>
              <p className={styles.bottleneckActivity}>
                {formatOverviewText(bottleneck.activity)}
              </p>
              <dl className={styles.metaRow}>
                <div className={styles.metaPair}>
                  <dt className={styles.metaTerm}>Wait Time</dt>
                  <dd className={styles.metaValue}>
                    {formatOverviewMinutes(bottleneck.waitMin)}
                  </dd>
                </div>
                {bottleneck.detail !== undefined ? (
                  <div className={styles.metaPair}>
                    <dt className={styles.metaTerm}>Detail</dt>
                    <dd className={styles.metaValue}>
                      {formatOverviewText(bottleneck.detail)}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          )}
        </section>

        <section className={styles.panel} aria-labelledby={variantsHeadingId}>
          <div className={styles.panelHeader}>
            <h2 id={variantsHeadingId} className={styles.panelTitle}>
              Top Variants
            </h2>
            <StatusLabel
              label={
                variants === null
                  ? 'Unknown'
                  : `${formatOverviewCount(variants.length)} ${
                      variants.length === 1 ? 'variant' : 'variants'
                    }`
              }
              tone={variants === null ? 'neutral' : 'info'}
            />
          </div>

          {variants === null ? (
            <p className={styles.panelMutedNote}>
              Top variants: Unknown. No variant breakdown has been prepared for
              this summary.
            </p>
          ) : variants.length === 0 ? (
            <p className={styles.panelMutedNote}>
              0 variants recorded in this prepared summary.
            </p>
          ) : (
            <ol className={styles.variantList}>
              {variants.map((variant, index) => {
                const pathText =
                  variant.steps && variant.steps.length > 0
                    ? variant.steps.join(' → ')
                    : formatOverviewText(variant.label);

                return (
                  <li key={variant.id} className={styles.variantItem}>
                    <div className={styles.variantTop}>
                      <span className={styles.variantRank}>#{index + 1}</span>
                      <p className={styles.variantPath}>{pathText}</p>
                    </div>
                    <div className={styles.variantStats}>
                      <span>
                        Cases:{' '}
                        <strong className={styles.variantStatStrong}>
                          {formatOverviewCount(variant.caseCount)}
                        </strong>
                      </span>
                      {variant.sharePct !== undefined ? (
                        <span>
                          Share:{' '}
                          <strong className={styles.variantStatStrong}>
                            {formatOverviewPercent(variant.sharePct)}
                          </strong>
                        </span>
                      ) : null}
                      {variant.medianElapsedMin !== undefined ? (
                        <span>
                          Median:{' '}
                          <strong className={styles.variantStatStrong}>
                            {formatOverviewMinutes(variant.medianElapsedMin)}
                          </strong>
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

/**
 * Responsive Overview dashboard view rendering prepared process metrics or honest
 * empty, loading, and error states without performing client-side metric calculations.
 */
export function OverviewDashboardView({
  state,
  importHref = '/imports',
  className,
}: OverviewDashboardViewProps) {
  const headerStatus = getHeaderStatus(state);
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Overview</h1>
          <p className={styles.subtitle}>
            Dataset-scoped process health, compliance gaps, bottleneck, and
            variant summary.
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
          title={state.title ?? 'No dataset imported yet'}
          description={
            state.description ??
            'Import an event log workbook to view case counts, mandatory compliance gaps, elapsed time, bottlenecks, and top process variants.'
          }
          action={{ label: 'Go to Imports', href: importHref }}
        />
      ) : null}

      {state.status === 'loading' ? (
        <LoadingState
          variant="panel"
          label={state.label ?? 'Loading overview metrics…'}
          description={
            state.description ??
            'Preparing case totals, compliance gaps, bottleneck, and top variants.'
          }
          rows={4}
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title={state.title ?? 'Unable to load overview'}
          message={state.message}
          code={state.code}
          details={state.details}
          onRetry={state.onRetry}
          action={{ label: 'Go to Imports', href: importHref }}
        />
      ) : null}

      {state.status === 'ready' ? (
        <PopulatedOverview data={state.data} />
      ) : null}
    </div>
  );
}
