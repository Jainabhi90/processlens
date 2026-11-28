import { useId } from 'react';
import Link from 'next/link';
import type { Activity, CaseResult } from '@/contracts';
import { EmptyState } from '../EmptyState';
import { ErrorState } from '../ErrorState';
import { KpiCard } from '../KpiCard';
import { LoadingState } from '../LoadingState';
import { StatusLabel } from '../StatusLabel';
import {
  CASE_MISSING_EVIDENCE_LABEL,
  formatCaseCount,
  formatCaseMinutes,
  formatCaseStatus,
  formatCaseText,
  formatDataQuality,
  formatElapsedKind,
  formatIstTimestamp,
} from './formatters';
import type { CaseDetailViewProps } from './types';
import styles from './CaseDetailView.module.css';

function renderEventIdOrMissing(
  label: string,
  eventId: string | null,
) {
  const hasId = typeof eventId === 'string' && eventId.trim().length > 0;
  return (
    <span className={styles.evidencePair}>
      <span>{label}:</span>
      {hasId ? (
        <span className={styles.codePill}>{eventId}</span>
      ) : (
        <StatusLabel
          label={CASE_MISSING_EVIDENCE_LABEL}
          tone="warning"
          size="sm"
        />
      )}
    </span>
  );
}

function PathSequence({
  steps,
  variant = 'observed',
}: {
  steps: readonly string[];
  variant?: 'observed' | 'expected';
}) {
  if (steps.length === 0) {
    return (
      <p className={styles.mutedNote}>
        0 {variant === 'expected' ? 'expected' : 'observed'} steps supplied.
      </p>
    );
  }

  return (
    <ol className={styles.pathList}>
      {steps.map((step, index) => (
        <li
          key={`${variant}-${index}-${step}`}
          className={
            variant === 'expected'
              ? `${styles.pathStep} ${styles.pathStepExpected}`
              : styles.pathStep
          }
        >
          <span className={styles.pathIndex}>{index + 1}</span>
          <span>{formatCaseText(step)}</span>
        </li>
      ))}
    </ol>
  );
}

function ActivityTimelineItem({
  activity,
  index,
}: {
  activity: Activity;
  index: number;
}) {
  return (
    <li className={styles.timelineItem}>
      <div className={styles.timelineHeader}>
        <div className={styles.timelineTitleGroup}>
          <span className={styles.timelineStepBadge}>Step {index + 1}</span>
          <h3 className={styles.timelineActivity}>
            {formatCaseText(activity.name)}
          </h3>
          <span className={styles.codePill}>
            {formatCaseText(activity.key)}
          </span>
        </div>

        <div className={styles.chipList}>
          {activity.flags.length === 0 ? (
            <StatusLabel label="0 flags" tone="neutral" size="sm" />
          ) : (
            activity.flags.map((flag, flagIndex) => (
              <StatusLabel
                key={`${activity.key}-flag-${flagIndex}-${flag}`}
                label={formatCaseText(flag)}
                tone="warning"
                size="sm"
              />
            ))
          )}
        </div>
      </div>

      <dl className={styles.timelineGrid}>
        <div className={styles.timelineField}>
          <dt className={styles.timelineTerm}>Start Time (IST)</dt>
          <dd className={styles.timelineValue}>
            {formatIstTimestamp(activity.startMs)}
          </dd>
        </div>

        <div className={styles.timelineField}>
          <dt className={styles.timelineTerm}>End Time (IST)</dt>
          <dd className={styles.timelineValue}>
            {formatIstTimestamp(activity.endMs)}
          </dd>
        </div>

        <div className={styles.timelineField}>
          <dt className={styles.timelineTerm}>Wait Time</dt>
          <dd className={styles.timelineValue}>
            {formatCaseMinutes(activity.waitMin)}
          </dd>
        </div>

        <div className={styles.timelineField}>
          <dt className={styles.timelineTerm}>Processing Time</dt>
          <dd className={styles.timelineValue}>
            {formatCaseMinutes(activity.processMin)}
          </dd>
        </div>
      </dl>

      <div className={styles.evidenceRow}>
        {renderEventIdOrMissing('Start event', activity.startEventId)}
        {renderEventIdOrMissing('End event', activity.endEventId)}
      </div>
    </li>
  );
}

function PopulatedCaseDetail({
  caseData,
  expectedPath,
  datasetLabel,
}: {
  caseData: CaseResult;
  expectedPath?: readonly string[] | null;
  datasetLabel?: string | null;
}) {
  const pathsHeadingId = useId();
  const flagsHeadingId = useId();
  const timelineHeadingId = useId();

  const statusMeta = formatCaseStatus(caseData.status);
  const qualityMeta = formatDataQuality(caseData.dataQuality);
  const elapsedKindMeta = formatElapsedKind(caseData.elapsedKind);
  const longestWait = caseData.longestWait;

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>
            Case {formatCaseText(caseData.caseId)}
          </h1>
          <p className={styles.subtitle}>
            Route: {formatCaseText(caseData.route)}
            {datasetLabel ? ` · ${datasetLabel}` : ''}
          </p>
        </div>

        <div className={styles.headerBadges}>
          <StatusLabel
            label={statusMeta.label}
            tone={statusMeta.tone}
            size="md"
          />
          <StatusLabel
            prefix="Quality:"
            label={qualityMeta.label}
            tone={qualityMeta.tone}
            size="md"
          />
        </div>
      </header>

      <section className={styles.kpiGrid} aria-label="Case summary metrics">
        <KpiCard
          label="Elapsed Time"
          value={formatCaseMinutes(caseData.elapsedMin)}
          status={elapsedKindMeta}
          accent="navy"
        />

        <KpiCard
          label="Data Quality"
          value={qualityMeta.label}
          status={qualityMeta}
          subtitle="Reconstruction completeness"
          accent={caseData.dataQuality === 'complete' ? 'teal' : 'navy'}
        />

        <KpiCard
          label="Longest Wait"
          value={
            longestWait ? formatCaseMinutes(longestWait.minutes) : 'Unknown'
          }
          subtitle={
            longestWait
              ? `${formatCaseText(longestWait.activity)} (${formatCaseText(
                  longestWait.stepKey,
                )})`
              : 'No longest wait supplied'
          }
          footer={
            longestWait ? (
              longestWait.eventIds.length > 0 ? (
                <span>Source events: {longestWait.eventIds.join(', ')}</span>
              ) : (
                <span>{CASE_MISSING_EVIDENCE_LABEL}</span>
              )
            ) : undefined
          }
          accent="teal"
        />

        <KpiCard
          label="Case Flags"
          value={formatCaseCount(caseData.flags.length)}
          status={{
            label:
              caseData.flags.length === 0
                ? '0 flags'
                : `${formatCaseCount(caseData.flags.length)} active`,
            tone: caseData.flags.length === 0 ? 'success' : 'warning',
          }}
          subtitle="Applicable case-level flags"
          accent="neutral"
        />
      </section>

      <div className={styles.panelGrid}>
        <section className={styles.panel} aria-labelledby={pathsHeadingId}>
          <div className={styles.panelHeader}>
            <h2 id={pathsHeadingId} className={styles.panelTitle}>
              Process Paths
            </h2>
            <StatusLabel
              label={`${formatCaseCount(caseData.path.length)} observed ${
                caseData.path.length === 1 ? 'step' : 'steps'
              }`}
              tone="info"
              size="sm"
            />
          </div>

          <div className={styles.pathGroup}>
            <div className={styles.chipList}>
              <p className={styles.pathLabel}>Observed Path</p>
              <StatusLabel label="Observed" tone="neutral" size="sm" />
            </div>
            <PathSequence steps={caseData.path} variant="observed" />
          </div>

          {expectedPath !== undefined ? (
            <div className={styles.pathGroup}>
              <div className={styles.chipList}>
                <p className={styles.pathLabel}>Expected Path</p>
                <StatusLabel label="Expected" tone="info" size="sm" />
              </div>
              {expectedPath === null ? (
                <StatusLabel label="Unknown" tone="neutral" size="sm" />
              ) : (
                <PathSequence steps={expectedPath} variant="expected" />
              )}
            </div>
          ) : null}
        </section>

        <section className={styles.panel} aria-labelledby={flagsHeadingId}>
          <div className={styles.panelHeader}>
            <h2 id={flagsHeadingId} className={styles.panelTitle}>
              Flags &amp; Source Evidence
            </h2>
            <StatusLabel
              label={
                caseData.evidenceIds.length > 0
                  ? `${formatCaseCount(caseData.evidenceIds.length)} evidence IDs`
                  : CASE_MISSING_EVIDENCE_LABEL
              }
              tone={caseData.evidenceIds.length > 0 ? 'info' : 'warning'}
              size="sm"
            />
          </div>

          <div className={styles.pathGroup}>
            <p className={styles.pathLabel}>Case Flags</p>
            <div className={styles.chipList}>
              {caseData.flags.length === 0 ? (
                <StatusLabel label="0 flags" tone="neutral" size="sm" />
              ) : (
                caseData.flags.map((flag, index) => (
                  <StatusLabel
                    key={`case-flag-${index}-${flag}`}
                    label={formatCaseText(flag)}
                    tone="warning"
                    size="sm"
                  />
                ))
              )}
            </div>
          </div>

          <div
            className={
              caseData.evidenceIds.length > 0
                ? styles.evidenceBlock
                : `${styles.evidenceBlock} ${styles.evidenceMissing}`
            }
          >
            <p className={styles.pathLabel}>Case Source Event IDs</p>
            {caseData.evidenceIds.length > 0 ? (
              <div className={styles.chipList}>
                {caseData.evidenceIds.map((eventId, index) => (
                  <span
                    key={`evidence-${index}-${eventId}`}
                    className={styles.codePill}
                  >
                    {eventId}
                  </span>
                ))}
              </div>
            ) : (
              <div className={styles.chipList}>
                <StatusLabel
                  label={CASE_MISSING_EVIDENCE_LABEL}
                  tone="warning"
                  size="sm"
                />
                <span className={styles.mutedNote}>
                  No case-level source event IDs were supplied.
                </span>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className={styles.panel} aria-labelledby={timelineHeadingId}>
        <div className={styles.panelHeader}>
          <h2 id={timelineHeadingId} className={styles.panelTitle}>
            Activity Timeline
          </h2>
          <StatusLabel
            label={`${formatCaseCount(caseData.activities.length)} ${
              caseData.activities.length === 1 ? 'activity' : 'activities'
            }`}
            tone="info"
            size="sm"
          />
        </div>

        {caseData.activities.length === 0 ? (
          <p className={styles.mutedNote}>
            0 activities recorded for this case.
          </p>
        ) : (
          <ol className={styles.timeline}>
            {caseData.activities.map((activity, index) => (
              <ActivityTimelineItem
                key={`${activity.key}-${index}`}
                activity={activity}
                index={index}
              />
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

/**
 * Displays prepared CaseResult details (paths, ordered IST activity timeline,
 * durations, longest wait, flags, data quality, and source event evidence)
 * or an honest unavailable/loading/error state.
 */
export function CaseDetailView({
  state,
  casesHref = '/cases',
  importHref = '/imports',
  className,
}: CaseDetailViewProps) {
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <Link href={casesHref} className={styles.backLink}>
        <span aria-hidden="true">←</span>
        <span>Back to Cases</span>
      </Link>

      {state.status === 'unavailable' ? (
        <>
          <header className={styles.header}>
            <div className={styles.headerText}>
              <h1 className={styles.title}>
                {state.caseId
                  ? `Case ${formatCaseText(state.caseId)}`
                  : 'Case detail'}
              </h1>
              <p className={styles.subtitle}>
                Detailed timeline, paths, flags, and source event evidence.
              </p>
            </div>
            <StatusLabel
              label="Case data unavailable"
              tone="neutral"
              size="md"
            />
          </header>

          <EmptyState
            statusLabel="Integration pending"
            title={state.title ?? 'Case data unavailable'}
            description={
              state.description ??
              'Case detail data is unavailable until dataset persistence and the case-detail API endpoint are integrated.'
            }
            action={{ label: 'Return to Cases', href: casesHref }}
            secondaryAction={{ label: 'Go to Imports', href: importHref }}
          />
        </>
      ) : null}

      {state.status === 'loading' ? (
        <LoadingState
          variant="panel"
          label={state.label ?? 'Loading case detail…'}
          description={
            state.description ??
            'Preparing activity timeline, IST timestamps, and source evidence.'
          }
          rows={5}
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title={state.title ?? 'Unable to load case detail'}
          message={state.message}
          code={state.code}
          details={state.details}
          onRetry={state.onRetry}
          action={{ label: 'Return to Cases', href: casesHref }}
        />
      ) : null}

      {state.status === 'ready' ? (
        <PopulatedCaseDetail
          caseData={state.caseData}
          expectedPath={state.expectedPath}
          datasetLabel={state.datasetLabel}
        />
      ) : null}
    </div>
  );
}
