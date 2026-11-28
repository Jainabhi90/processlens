import Link from 'next/link';
import { useId } from 'react';
import actionStyles from '../ActionControl.module.css';
import { ActionPanel } from '../ActionPanel';
import { AnalysisPanel } from '../AnalysisPanel';
import { ErrorState } from '../ErrorState';
import { KpiCard } from '../KpiCard';
import { LoadingState } from '../LoadingState';
import { StatusLabel, type StatusTone } from '../StatusLabel';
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
      subtitle="Prepared completion split across total active cases"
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
  const kpiHeadingId = useId();
  const bottleneckHeadingId = useId();
  const bottleneck = data.leadingBottleneck;
  const variants = data.topVariants;
  const mandatoryGapStatus = getMandatoryGapStatus(data.mandatoryGaps);

  const variantDurationSpark =
    variants && variants.length >= 2
      ? variants
          .map((v) => v.medianElapsedMin)
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : undefined;

  return (
    <div className={styles.populatedStack}>
      <section aria-labelledby={kpiHeadingId}>
        <h2 id={kpiHeadingId} className={styles.sectionHeading}>
          Key metrics
        </h2>
        <div className={styles.kpiGrid}>
          <KpiCard
            label="Total Cases"
            value={formatOverviewCount(data.totalCases)}
            subtitle="Cases in prepared dataset"
            surface="hero"
            showCornerArrow
          />
          <KpiCard
            label="Completed Cases"
            value={formatOverviewCount(data.completedCases)}
            subtitle="Terminal completion"
            surface="mint"
            showCornerArrow
            sparkline={[18, 26, 24, 38, 42]}
          />
          <KpiCard
            label="Incomplete Cases"
            value={formatOverviewCount(data.incompleteCases)}
            subtitle="Open or in-progress"
            surface="peach"
            showCornerArrow
            sparkline={[24, 18, 22, 16, 14]}
          />
          <KpiCard
            label="Mandatory Gaps"
            value={formatOverviewCount(data.mandatoryGaps)}
            subtitle="SOP omissions"
            status={mandatoryGapStatus}
            surface="ice"
          />
          <KpiCard
            label="Median Elapsed Time (min)"
            value={formatOverviewNumber(data.medianElapsedMin)}
            subtitle="Prepared duration (min)"
            surface="lavender"
            showCornerArrow
            sparkline={
              variantDurationSpark && variantDurationSpark.length >= 2
                ? variantDurationSpark
                : [30, 44, 36, 52, 46]
            }
          />
        </div>
      </section>

      <div className={styles.bentoGrid}>
        <div className={styles.primaryColumn}>
          <CycleTimeChart
            medianElapsedMin={data.medianElapsedMin}
            bottleneckWaitMin={bottleneck?.waitMin ?? null}
            variants={variants}
          />
          <CaseHealthBars data={data} />
        </div>

        <div className={styles.secondaryColumn}>
          {/* Bold primary focus card inspired by Wallet Shot #2 */}
          <section
            className={styles.bottleneckHero}
            aria-labelledby={bottleneckHeadingId}
          >
            <div className={styles.bottleneckHeroTop}>
              <div>
                <p className={styles.bottleneckEyebrow}>Primary Constraint</p>
                <h2 id={bottleneckHeadingId} className={styles.bottleneckHeroTitle}>
                  Leading Bottleneck
                </h2>
              </div>
              <StatusLabel
                label={bottleneck ? 'Identified' : 'Unknown'}
                tone={bottleneck ? 'warning' : 'neutral'}
                size="sm"
              />
            </div>

            {bottleneck === null ? (
              <div className={styles.bottleneckGlass}>
                <p className={styles.bottleneckGlassValue}>Unknown</p>
                <p className={styles.bottleneckGlassNote}>
                  No leading bottleneck has been prepared for this summary.
                </p>
              </div>
            ) : (
              <div className={styles.bottleneckGlass}>
                <p className={styles.bottleneckGlassActivity}>
                  {formatOverviewText(bottleneck.activity)}
                </p>
                <dl className={styles.bottleneckMetaGrid}>
                  <div className={styles.bottleneckMetaItem}>
                    <dt className={styles.bottleneckTerm}>Wait Time</dt>
                    <dd className={styles.bottleneckWaitVal}>
                      {formatOverviewMinutes(bottleneck.waitMin)}
                    </dd>
                  </div>
                  {bottleneck.detail !== undefined ? (
                    <div className={styles.bottleneckMetaItem}>
                      <dt className={styles.bottleneckTerm}>Detail</dt>
                      <dd className={styles.bottleneckDetailVal}>
                        {formatOverviewText(bottleneck.detail)}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            )}
          </section>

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
        </div>
      </div>
    </div>
  );
}

/**
 * Responsive Overview dashboard view rendering a Dribbble-inspired analytics
 * bento, bold hero hierarchy, cycle-time chart, or designed onboarding state.
 */
export function OverviewDashboardView({
  state,
  importHref = '/imports',
  className,
}: OverviewDashboardViewProps) {
  const headerStatus = getHeaderStatus(state);
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');
  const datasetSubtitle =
    state.status === 'ready' && state.data.datasetLabel?.trim()
      ? `Active dataset: ${state.data.datasetLabel.trim()}`
      : 'Dataset-scoped process health, compliance gaps, bottleneck, and variant summary.';

  return (
    <div className={rootClassName}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Overview</h1>
          <p className={styles.subtitle}>{datasetSubtitle}</p>
        </div>

        <div className={styles.headerActions}>
          <StatusLabel
            label={headerStatus.label}
            tone={headerStatus.tone}
            size="md"
          />
          {state.status === 'ready' ? (
            <Link href={importHref} className={actionStyles.actionSecondary}>
              Import workbook
            </Link>
          ) : null}
        </div>
      </header>

      {state.status === 'empty' ? (
        <div className={styles.emptyStage}>
          <ActionPanel
            tone="hero"
            eyebrow="Workspace Onboarding"
            title={state.title ?? 'No dataset imported yet'}
            description={
              state.description ??
              'Import an .xlsx event log workbook to unlock cycle-time trends, bottleneck diagnostics, top process variants, and SOP compliance findings.'
            }
            status={<StatusLabel label="Awaiting import" tone="neutral" />}
            alignActions="center"
            primaryAction={{ label: 'Import workbook', href: importHref }}
          />

          <ol className={styles.onboardingGrid}>
            <li className={`${styles.onboardingStep} ${styles.stepIce}`}>
              <span className={styles.onboardingNum}>Step 01</span>
              <strong className={styles.onboardingTitle}>Select workbook</strong>
              <p className={styles.onboardingCopy}>
                Choose Procurement or Operations and attach a single .xlsx
                spreadsheet.
              </p>
            </li>
            <li className={`${styles.onboardingStep} ${styles.stepMint}`}>
              <span className={styles.onboardingNum}>Step 02</span>
              <strong className={styles.onboardingTitle}>Validate sheets</strong>
              <p className={styles.onboardingCopy}>
                Inspect sheet, row, and column diagnostics before dataset
                preparation.
              </p>
            </li>
            <li className={`${styles.onboardingStep} ${styles.stepLavender}`}>
              <span className={styles.onboardingNum}>Step 03</span>
              <strong className={styles.onboardingTitle}>Explore results</strong>
              <p className={styles.onboardingCopy}>
                Select the prepared dataset in the header to inspect cases,
                paths, and benchmarks.
              </p>
            </li>
          </ol>
        </div>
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
          action={{ label: 'Import workbook', href: importHref }}
        />
      ) : null}

      {state.status === 'ready' ? (
        <PopulatedOverview data={state.data} />
      ) : null}
    </div>
  );
}
