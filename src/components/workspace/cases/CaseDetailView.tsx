import Link from 'next/link';
import type {
  Activity,
  CaseInput,
  CaseResult,
  Event,
  Issue,
  SOPStep,
} from '@/contracts';
import { ActionPanel } from '../ActionPanel';
import { AnalysisPanel } from '../AnalysisPanel';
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
      <span className={styles.evidenceLabel}>{label}:</span>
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
      <div className={styles.timelineMarker} aria-hidden="true">
        {index + 1}
      </div>

      <div className={styles.timelineContent}>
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
      </div>
    </li>
  );
}

function PopulatedCaseDetail({
  caseData,
  expectedPath,
  caseInput,
  events,
  sop,
  issues,
  datasetLabel,
}: {
  caseData: CaseResult;
  expectedPath?: readonly string[] | null;
  caseInput?: CaseInput | null;
  events?: readonly Event[] | null;
  sop?: readonly SOPStep[] | null;
  issues?: readonly Issue[] | null;
  datasetLabel?: string | null;
}) {
  const statusMeta = formatCaseStatus(caseData.status);
  const qualityMeta = formatDataQuality(caseData.dataQuality);
  const elapsedKindMeta = formatElapsedKind(caseData.elapsedKind);
  const longestWait = caseData.longestWait;

  return (
    <div className={styles.detailStack}>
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

      {caseData.flags.includes('MISSING_MANDATORY') && <aside role="status" className={styles.controlNotice}><strong>Missing mandatory control</strong><p>This completed case is missing a required control. Complete data quality means the recorded events are reconstructable; it does not mean the process followed its controls. Compare the observed and expected paths below.</p></aside>}
      <section className={styles.kpiGrid} aria-label="Case summary metrics">
        <KpiCard
          label="Elapsed Time"
          value={formatCaseMinutes(caseData.elapsedMin)}
          status={elapsedKindMeta}
          surface="hero"
        />

        <KpiCard
          label="Data Quality"
          value={qualityMeta.label}
          status={qualityMeta}
          subtitle="Reconstruction completeness"
          surface="mint"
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
          surface="ice"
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
          surface="peach"
        />
      </section>

      {/* Evidence-first split: primary Activity Timeline on the left, Paths & Evidence rail on the right */}
      <div className={styles.evidenceLayout}>
        <div className={styles.timelineColumn}>
          <AnalysisPanel
            title="Activity Timeline"
            subtitle="Ordered execution steps in IST with wait, processing, and source event IDs"
            headerMeta={
              <StatusLabel
                label={`${formatCaseCount(caseData.activities.length)} ${
                  caseData.activities.length === 1 ? 'activity' : 'activities'
                }`}
                tone="info"
                size="sm"
              />
            }
          >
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
          </AnalysisPanel>
        </div>

        <aside className={styles.sideRail} aria-label="Paths and source evidence">
          <AnalysisPanel
            title="Process Paths"
            subtitle="Observed event sequence compared against expected SOP path"
            headerMeta={
              <StatusLabel
                label={`${formatCaseCount(caseData.path.length)} observed ${
                  caseData.path.length === 1 ? 'step' : 'steps'
                }`}
                tone="info"
                size="sm"
              />
            }
          >
            <div className={styles.railStack}>
              <div className={styles.pathGroup}>
                <div className={styles.pathHeader}>
                  <p className={styles.pathLabel}>Observed Path</p>
                  <StatusLabel label="Observed" tone="neutral" size="sm" />
                </div>
                <PathSequence steps={caseData.path} variant="observed" />
              </div>

              {caseData.completedPath.length > 0 ? (
                <div className={styles.pathGroupDivider}>
                  <div className={styles.pathHeader}>
                    <p className={styles.pathLabel}>Completed Path</p>
                    <StatusLabel label="Completed" tone="success" size="sm" />
                  </div>
                  <PathSequence steps={caseData.completedPath} variant="observed" />
                </div>
              ) : null}

              {expectedPath !== undefined ? (
                <div className={styles.pathGroupDivider}>
                  <div className={styles.pathHeader}>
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
            </div>
          </AnalysisPanel>

          <details className={styles.details}><summary>Source evidence, case attributes and rules</summary>          <AnalysisPanel
            title="Flags & Source Evidence"
            subtitle="Case-level conformance flags and raw source event references"
            headerMeta={
              <StatusLabel
                label={
                  caseData.evidenceIds.length > 0
                    ? `${formatCaseCount(caseData.evidenceIds.length)} evidence IDs`
                    : CASE_MISSING_EVIDENCE_LABEL
                }
                tone={caseData.evidenceIds.length > 0 ? 'info' : 'warning'}
                size="sm"
              />
            }
          >
            <div className={styles.railStack}>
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
            </div>
          </AnalysisPanel>

          {caseInput ? (
            <AnalysisPanel
              title="Case Attributes"
              subtitle="Normalized case metadata and opening timestamp"
            >
              <dl className={styles.timelineGrid}>
                <div className={styles.timelineField}>
                  <dt className={styles.timelineTerm}>Opened (IST)</dt>
                  <dd className={styles.timelineValue}>
                    {formatIstTimestamp(caseInput.openedAtMs)}
                  </dd>
                </div>
                <div className={styles.timelineField}>
                  <dt className={styles.timelineTerm}>Priority</dt>
                  <dd className={styles.timelineValue}>
                    {formatCaseText(caseInput.priority)}
                  </dd>
                </div>
                <div className={styles.timelineField}>
                  <dt className={styles.timelineTerm}>Complexity</dt>
                  <dd className={styles.timelineValue}>
                    {formatCaseText(caseInput.complexity)}
                  </dd>
                </div>
                <div className={styles.timelineField}>
                  <dt className={styles.timelineTerm}>Site</dt>
                  <dd className={styles.timelineValue}>
                    {formatCaseText(caseInput.site)}
                  </dd>
                </div>
                <div className={styles.timelineField}>
                  <dt className={styles.timelineTerm}>Channel</dt>
                  <dd className={styles.timelineValue}>
                    {formatCaseText(caseInput.channel)}
                  </dd>
                </div>
                <div className={styles.timelineField}>
                  <dt className={styles.timelineTerm}>Route Auth</dt>
                  <dd className={styles.timelineValue}>
                    {formatCaseText(caseInput.routeAuthorization)}
                  </dd>
                </div>
              </dl>
            </AnalysisPanel>
          ) : null}

          {sop ? (
            <AnalysisPanel
              title="Applicable SOP"
              subtitle="Expected route sequence and control requirements"
              headerMeta={
                <StatusLabel
                  label={`${formatCaseCount(sop.length)} steps`}
                  tone="info"
                  size="sm"
                />
              }
            >
              {sop.length === 0 ? (
                <p className={styles.mutedNote}>0 SOP steps supplied.</p>
              ) : (
                <ol className={styles.pathList}>
                  {sop.map((step) => (
                    <li
                      key={`${step.route}-${step.sequence}-${step.activity}`}
                      className={styles.pathStep}
                    >
                      <span className={styles.pathIndex}>{step.sequence}</span>
                      <span>
                        {formatCaseText(step.activity)} ({step.control} ·{' '}
                        {step.route})
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </AnalysisPanel>
          ) : null}

          {issues ? (
            <AnalysisPanel
              title="Case Issues"
              subtitle="Workbook validation issues. Process control findings are shown separately."
              headerMeta={
                <StatusLabel
                  label={`${formatCaseCount(issues.length)} ${
                    issues.length === 1 ? 'issue' : 'issues'
                  }`}
                  tone={issues.length === 0 ? 'success' : 'warning'}
                  size="sm"
                />
              }
            >
              {issues.length === 0 ? (
                <p className={styles.mutedNote}>0 issues reported.</p>
              ) : (
                <ul className={styles.pathList}>
                  {issues.map((issue, idx) => (
                    <li key={`${issue.code}-${idx}`} className={styles.pathStep}>
                      <StatusLabel
                        label={issue.severity === 'fatal' ? 'Error' : 'Warning'}
                        tone={issue.severity === 'fatal' ? 'danger' : 'warning'}
                        size="sm"
                      />
                      <span>
                        {formatCaseText(issue.sheet)} row{' '}
                        {formatCaseCount(issue.row)} · {issue.code}:{' '}
                        {formatCaseText(issue.message)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </AnalysisPanel>
          ) : null}

          {events ? (
            <AnalysisPanel
              title="Source Event Rows"
              subtitle="Workbook event rows linked to this case"
              headerMeta={
                <StatusLabel
                  label={`${formatCaseCount(events.length)} events`}
                  tone="info"
                  size="sm"
                />
              }
            >
              {events.length === 0 ? (
                <p className={styles.mutedNote}>
                  {CASE_MISSING_EVIDENCE_LABEL}: 0 source events supplied.
                </p>
              ) : (
                <ul className={styles.pathList}>
                  {events.map((ev) => (
                    <li key={ev.eventId} className={styles.pathStep}>
                      <span className={styles.codePill}>{ev.eventId}</span>
                      <span>
                        {formatCaseText(ev.activity)} ({ev.lifecycle}) ·{' '}
                        {formatIstTimestamp(ev.tsMs)} · Row{' '}
                        {formatCaseCount(ev.sourceRow)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </AnalysisPanel>
          ) : null}          </details>
        </aside>
      </div>
    </div>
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

          <ActionPanel
            title={state.title ?? 'Case data unavailable'}
            description={
              state.description ??
              'Case detail data is unavailable until dataset persistence and the case-detail API endpoint are integrated.'
            }
            status={<StatusLabel label="Integration pending" tone="neutral" />}
            primaryAction={{ label: 'Return to Cases', href: casesHref }}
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
          caseInput={state.caseInput}
          events={state.events}
          sop={state.sop}
          issues={state.issues}
          datasetLabel={state.datasetLabel}
        />
      ) : null}
    </div>
  );
}
