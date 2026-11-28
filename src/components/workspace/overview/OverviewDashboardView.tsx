import Link from 'next/link';
import { useId } from 'react';
import actionStyles from '../ActionControl.module.css';
import { ActionPanel } from '../ActionPanel';
import { AnalysisPanel } from '../AnalysisPanel';
import { ErrorState } from '../ErrorState';
import { KpiCard } from '../KpiCard';
import { LoadingState } from '../LoadingState';
import { StatusLabel, type StatusTone } from '../StatusLabel';
import { NavIcon } from '../navigation/NavIcon';
import { ElapsedTrend } from './ElapsedTrend';
import { CycleTimeChart } from './CycleTimeChart';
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
        label: 'Unavailable',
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

function CaseHealthBars({ data }: { data: OverviewMetricsData }) {
  const total = data.totalCases;
  const completed = data.completedCases;
  const incomplete = data.incompleteCases;

  const hasRatio =
    typeof total === 'number' &&
    total > 0 &&
    typeof completed === 'number' &&
    typeof incomplete === 'number';

  const completedWidth = hasRatio
    ? Math.min(100, Math.max(0, Math.round((completed / total) * 100)))
    : 0;
  const incompleteWidth = hasRatio
    ? Math.min(100, Math.max(0, Math.round((incomplete / total) * 100)))
    : 0;

  return (
    <AnalysisPanel
      title="Case Outcome Distribution"
      subtitle="Completion status across the selected dataset"
      headerMeta={
        <StatusLabel
          label={
            total !== null ? `${formatOverviewCount(total)} total` : 'Unknown'
          }
          tone="neutral"
          size="sm"
        />
      }
    >
      <div className={styles.statsStack}>
        <div className={styles.statRow}>
          <div className={styles.statTop}>
            <span className={styles.statName}>Completed Cases</span>
            <span className={styles.statMeta}>
              <strong className={styles.statCount}>
                {formatOverviewCount(completed)}
              </strong>{' '}
              {hasRatio ? `/ Max ${formatOverviewCount(total)}` : ''}
            </span>
          </div>
          <div className={styles.progressTrack} aria-hidden="true">
            <div
              className={`${styles.progressFill} ${styles.progressMint}`}
              style={{ width: `${completedWidth}%` }}
            />
          </div>
        </div>

        <div className={styles.statRow}>
          <div className={styles.statTop}>
            <span className={styles.statName}>Incomplete Cases</span>
            <span className={styles.statMeta}>
              <strong className={styles.statCount}>
                {formatOverviewCount(incomplete)}
              </strong>{' '}
              {hasRatio ? `/ Max ${formatOverviewCount(total)}` : ''}
            </span>
          </div>
          <div className={styles.progressTrack} aria-hidden="true">
            <div
              className={`${styles.progressFill} ${styles.progressPeach}`}
              style={{ width: `${incompleteWidth}%` }}
            />
          </div>
        </div>
      </div>
    </AnalysisPanel>
  );
}

function PopulatedOverview({ data }: { data: OverviewMetricsData }) {
  const headingId = useId();
  const { periods, topVariants: variants, activity } = data;
  const bottlenecks = data.bottlenecks ?? (data.leadingBottleneck ? [data.leadingBottleneck] : []);
  const mandatoryGapStatus = getMandatoryGapStatus(data.mandatoryGaps);
  const completionRate = data.totalCases && data.completedCases !== null
    ? formatOverviewPercent(100 * data.completedCases / data.totalCases)
    : null;
  const durationInHours = data.medianElapsedMin === null ? null : data.medianElapsedMin / 60;
  const periodMedians = periods?.map((period) => period.medianMinutes);
  const durationSparkline = periodMedians?.every((minutes) => minutes !== null)
    ? periodMedians
    : undefined;

  return (
    <div className={styles.populatedStack}>
      <section className={styles.hero} aria-labelledby={headingId}>
        <div className={styles.heroContent}>
          <h2 id={headingId}>
            {data.leadingBottleneck?.activity ? 'Largest average queue' : periods ? 'Procurement summary' : 'Dataset summary'}
          </h2>
          {data.leadingBottleneck?.activity ? <>
            <p className={styles.heroInsight}>{data.leadingBottleneck.activity}</p>
            <p className={styles.heroLabel}><strong>{formatOverviewMinutes(data.leadingBottleneck.waitMin)}</strong> average wait · {formatOverviewCount(data.totalCases)} Total Cases</p>
            <Link href="/intelligence" className={styles.heroAction}>Investigate this delay</Link>
          </> : <><p className={styles.heroMetric}>{formatOverviewCount(data.totalCases)}</p><p className={styles.heroLabel}>Total Cases</p></>}
        </div>
        {completionRate && (
          <div className={styles.heroContext}>
            <span className={styles.heroIcon}><NavIcon name="compliance" /></span>
            <div>
              <strong>{completionRate}</strong>
              <span>Completion rate</span>
            </div>
          </div>
        )}
      </section>

      <section aria-label="Case metrics" className={styles.kpiGrid}>
        <KpiCard label="Completed Cases" value={formatOverviewCount(data.completedCases)}
          subtitle={periods ? 'Completed in the workbook' : 'Terminal completion'} surface="mint"
          sparkline={periods?.map((period) => period.completedCases)}
          footer={!periods ? <Link href="/cases?status=Completed">View completed cases</Link> : undefined} />
        <KpiCard label="Incomplete Cases" value={formatOverviewCount(data.incompleteCases)}
          subtitle={periods ? "Open at the end of the sample" : "Open or in progress"} surface="peach"
          sparkline={periods?.map((period) => period.incompleteCases)}
          footer={!periods ? <Link href="/cases?status=In%20progress">View incomplete cases</Link> : undefined} />
        <KpiCard label={periods ? 'Median cycle time' : 'Median Elapsed Time (min)'}
          value={periods && durationInHours !== null ? `${formatOverviewNumber(durationInHours)} h` : formatOverviewNumber(data.medianElapsedMin)}
          subtitle={data.elapsedSubtitle ?? (periods ? 'Opening to completed payment' : 'Recorded duration')} surface="ice"
          sparkline={durationSparkline} />
      </section>

      <div className={styles.bentoGrid}>
        <div className={styles.column}>
          {periods ? <ElapsedTrend periods={periods} /> : (
            <CycleTimeChart medianElapsedMin={data.medianElapsedMin}
              bottleneckWaitMin={data.leadingBottleneck?.waitMin ?? null} variants={variants} />
          )}
          {!periods && <CaseHealthBars data={data} />}
          <AnalysisPanel title="Compliance coverage">
            <div className={styles.coverageStack}>
              <div className={styles.coverage}>
                <div>
                  <strong>Mandatory Gaps</strong>
                  {periods && <p>Completed cases missing a mandatory SOP activity.</p>}
                </div>
                <StatusLabel {...mandatoryGapStatus} />
              </div>
              {periods && (
                <div className={styles.coverage}>
                  <div>
                    <strong>SLA breaches</strong>
                    <p>The workbook provides no SLA target.</p>
                  </div>
                  <StatusLabel label="Unknown" tone="neutral" />
                </div>
              )}
            </div>
          </AnalysisPanel>
        </div>

        <div className={styles.column}>
          <AnalysisPanel title="Bottlenecks" subtitle={periods ? 'Median queue wait by activity' : 'Activities ranked by average queue wait'} flushBody>
            {bottlenecks.length ? (
              <ol className={styles.railList}>
                {bottlenecks.map((bottleneck, i) => (
                  <li key={bottleneck.activity ?? i}>
                    <span className={styles.railIcon}><NavIcon name="benchmark" /></span>
                    <div>
                      <strong>{formatOverviewText(bottleneck.activity)}</strong>
                      {bottleneck.detail && <small>{bottleneck.detail}</small>}
                    </div>
                    <b>{formatOverviewMinutes(bottleneck.waitMin)}</b>
                  </li>
                ))}
              </ol>
            ) : <p className={styles.panelMutedNote}>Unknown</p>}
          </AnalysisPanel>

          {activity ? (
            <AnalysisPanel title="Case activity" subtitle="Opened by month and eventually completed" flushBody>
              {activity.length ? (
                <ul className={styles.railList}>
                  {activity.map((month) => (
                    <li key={month.label}>
                      <span className={styles.railIcon}><NavIcon name="cases" /></span>
                      <div><strong>{month.label}</strong><small>{formatOverviewCount(month.completed)} completed</small></div>
                      <b>{formatOverviewCount(month.opened)} opened</b>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.panelMutedNote}>Unknown</p>}
            </AnalysisPanel>
          ) : (
            <AnalysisPanel
            title="Top Variants"
            subtitle="Most frequent end-to-end activity paths"
            headerMeta={
              <StatusLabel
                label={
                  variants === null
                    ? 'Unknown'
                    : `${formatOverviewCount(variants.length)} ${
                        variants.length === 1 ? 'variant' : 'variants'
                      }`
                }
                tone={variants === null ? 'neutral' : 'info'}
                size="sm"
              />
            }
            flushBody={variants !== null && variants.length > 0}
          >
            {variants === null ? (
              <p className={styles.panelMutedNote}>
                Top variants: Unknown. No variant breakdown has been prepared
                for this summary.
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
                    <li key={variant.id} className={styles.variantRow}>
                      <div className={styles.variantPathBlock}>
                        <span className={styles.variantRank}>#{index + 1}</span>
                        <p className={styles.variantPath}>{pathText}</p>
                      </div>
                      <div className={styles.variantStats}>
                        <span className={styles.variantStat}>
                          Cases:{' '}
                          <strong className={styles.variantStatStrong}>
                            {formatOverviewCount(variant.caseCount)}
                          </strong>
                        </span>
                        {variant.sharePct !== undefined ? (
                          <span className={styles.variantStat}>
                            Share:{' '}
                            <strong className={styles.variantStatStrong}>
                              {formatOverviewPercent(variant.sharePct)}
                            </strong>
                          </span>
                        ) : null}
                        {variant.medianElapsedMin !== undefined ? (
                          <span className={styles.variantStat}>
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
          </AnalysisPanel>
          )}
        </div>
      </div>
    </div>
  );
}

export function OverviewDashboardView({
  state,
  importHref = '/imports',
  className,
}: OverviewDashboardViewProps) {
  const headerStatus = getHeaderStatus(state);
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');
  const ready = state.status === 'ready';
  const trend = ready && state.data.periods !== undefined;

  return (
    <div className={rootClassName}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{trend ? 'Procurement overview' : 'Overview'}</h1>
          <p className={styles.subtitle}>{trend
            ? 'Procure-to-pay case outcomes, cycle time, and queue waits.'
            : 'Monitor process performance and investigate where cases slow down.'}
          </p>
        </div>
        <div className={styles.headerActions}>
          {state.status !== 'error' && <StatusLabel label={headerStatus.label} tone={headerStatus.tone} size="md" />}
          {ready && (
            <Link href={importHref} className={actionStyles.actionPrimary}>Import workbook</Link>
          )}
        </div>
      </header>

      {state.status === 'empty' && (
        <div className={styles.emptyStage}>
          <ActionPanel
            tone="hero"
            className={styles.emptyPanel}
            title={state.title ?? 'No dataset imported yet'}
            description={state.description ?? 'Import an .xlsx event log to see cycle times, bottlenecks, and case outcomes.'}
            alignActions="center"
            primaryAction={{ label: 'Import workbook', href: importHref }}
          >
            <span className={styles.emptyIcon}><NavIcon name="imports" /></span>
          </ActionPanel>
        </div>
      )}

      {state.status === 'loading' && (
        <LoadingState variant="panel" label={state.label ?? 'Loading overview metrics…'}
          description={state.description} rows={4} />
      )}

      {state.status === 'error' && (
        <ErrorState title={state.title ?? 'Unable to load overview'} message={state.message}
          code={state.code} details={state.details} onRetry={state.onRetry}
          action={{ label: 'Import workbook', href: importHref }} />
      )}

      {ready && <PopulatedOverview data={state.data} />}
    </div>
  );
}
