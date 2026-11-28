import { useId } from 'react';
import Link from 'next/link';
import { getDefaultCaseHref } from '../cases';
import { EmptyState } from '../EmptyState';
import { ErrorState } from '../ErrorState';
import { KpiCard } from '../KpiCard';
import { LoadingState } from '../LoadingState';
import { StatusLabel, type StatusTone } from '../StatusLabel';
import {
  COMPLIANCE_CATEGORY_LABELS,
  COMPLIANCE_CATEGORY_ORDER,
  COMPLIANCE_MISSING_EVIDENCE_LABEL,
  formatComplianceCount,
  formatComplianceText,
  formatEvidenceCompleteness,
  formatFindingStatus,
} from './formatters';
import type {
  CompliancePreparedData,
  ComplianceViewProps,
} from './types';
import styles from './ComplianceView.module.css';

function getHeaderStatus(state: ComplianceViewProps['state']): {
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
        label: state.data.datasetLabel?.trim() || 'Prepared findings',
        tone: 'info',
      };
  }
}

function PopulatedCompliance({
  data,
  getCaseHref,
}: {
  data: CompliancePreparedData;
  getCaseHref: (caseId: string) => string;
}) {
  const categoriesHeadingId = useId();
  const findingsHeadingId = useId();
  const findings = data.findings;

  return (
    <>
      <section aria-labelledby={categoriesHeadingId}>
        <h2 id={categoriesHeadingId} className={styles.sectionHeading}>
          Compliance categories
        </h2>
        <div className={styles.categoryGrid}>
          {COMPLIANCE_CATEGORY_ORDER.map((categoryKey) => {
            const metrics = data.categories[categoryKey];
            const count = metrics?.count ?? null;
            const denominator = metrics?.denominator ?? null;

            const statusBadge =
              count === null || !Number.isFinite(count)
                ? { label: 'Unknown', tone: 'neutral' as const }
                : count === 0
                  ? { label: '0 records', tone: 'success' as const }
                  : {
                      label: `${formatComplianceCount(count)} flagged`,
                      tone: 'warning' as const,
                    };

            return (
              <KpiCard
                key={categoryKey}
                label={COMPLIANCE_CATEGORY_LABELS[categoryKey]}
                value={formatComplianceCount(count)}
                subtitle={`Denominator: ${formatComplianceCount(denominator)} cases`}
                status={statusBadge}
                accent={
                  count !== null && count > 0
                    ? 'navy'
                    : count === 0
                      ? 'teal'
                      : 'neutral'
                }
              />
            );
          })}
        </div>
      </section>

      <section
        className={styles.findingsPanel}
        aria-labelledby={findingsHeadingId}
      >
        <div className={styles.panelHeader}>
          <h2 id={findingsHeadingId} className={styles.panelTitle}>
            Compliance Findings
          </h2>
          <div className={styles.headerBadges}>
            {data.totalFindings !== undefined ||
            data.totalCasesDenominator !== undefined ? (
              <StatusLabel
                label={`Prepared total: ${formatComplianceCount(
                  data.totalFindings,
                )} / ${formatComplianceCount(data.totalCasesDenominator)} cases`}
                tone="info"
                size="sm"
              />
            ) : null}
            <StatusLabel
              label={
                findings === null
                  ? 'Unknown'
                  : `${formatComplianceCount(findings.length)} ${
                      findings.length === 1 ? 'record' : 'records'
                    }`
              }
              tone={findings === null ? 'neutral' : 'info'}
              size="sm"
            />
          </div>
        </div>

        {findings === null ? (
          <p className={styles.mutedNote}>
            Findings list: Unknown. No finding records were supplied in this
            prepared summary.
          </p>
        ) : findings.length === 0 ? (
          <p className={styles.mutedNote}>
            0 compliance finding records in this prepared summary.
          </p>
        ) : (
          <ul className={styles.findingsList}>
            {findings.map((finding, index) => {
              const findingStatusMeta = formatFindingStatus(
                finding.findingStatus,
              );
              const evidenceMeta = formatEvidenceCompleteness(
                finding.evidenceCompleteness,
              );

              return (
                <li
                  key={`${finding.id}-${index}`}
                  className={styles.findingCard}
                >
                  <div className={styles.findingTop}>
                    <div className={styles.findingTags}>
                      <StatusLabel
                        label={COMPLIANCE_CATEGORY_LABELS[finding.category]}
                        tone="info"
                        size="sm"
                      />
                      <span className={styles.codePill}>
                        {formatComplianceText(finding.code)}
                      </span>
                      <StatusLabel
                        label={findingStatusMeta.label}
                        tone={findingStatusMeta.tone}
                        size="sm"
                      />
                      <StatusLabel
                        label={evidenceMeta.label}
                        tone={evidenceMeta.tone}
                        size="sm"
                      />
                    </div>

                    <Link
                      href={getCaseHref(finding.caseId)}
                      className={styles.caseLink}
                    >
                      Case {formatComplianceText(finding.caseId)}
                    </Link>
                  </div>

                  <p className={styles.findingMessage}>
                    {formatComplianceText(finding.message)}
                  </p>

                  {finding.flags && finding.flags.length > 0 ? (
                    <div className={styles.metaSection}>
                      <p className={styles.metaLabel}>Case Flags</p>
                      <div className={styles.chipList}>
                        {finding.flags.map((flag, flagIndex) => (
                          <StatusLabel
                            key={`${finding.id}-flag-${flagIndex}-${flag}`}
                            label={formatComplianceText(flag)}
                            tone="warning"
                            size="sm"
                          />
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className={styles.metaSection}>
                    <p className={styles.metaLabel}>Source Evidence IDs</p>
                    <div className={styles.chipList}>
                      {finding.evidenceIds.length > 0 ? (
                        finding.evidenceIds.map((eventId, evIndex) => (
                          <span
                            key={`${finding.id}-ev-${evIndex}-${eventId}`}
                            className={styles.codePill}
                          >
                            {eventId}
                          </span>
                        ))
                      ) : (
                        <StatusLabel
                          label={COMPLIANCE_MISSING_EVIDENCE_LABEL}
                          tone="warning"
                          size="sm"
                        />
                      )}
                    </div>
                  </div>

                  {finding.limitations.length > 0 ? (
                    <div className={styles.metaSection}>
                      <p className={styles.metaLabel}>Record Limitations</p>
                      <ul className={styles.limitationsList}>
                        {finding.limitations.map((limitation, limIndex) => (
                          <li key={`${finding.id}-lim-${limIndex}`}>
                            {limitation}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

/**
 * Displays prepared compliance findings across five fixed categories with factual
 * pending/final and complete/partial evidence labels and case-detail links.
 */
export function ComplianceView({
  state,
  importHref = '/imports',
  getCaseHref = getDefaultCaseHref,
  className,
}: ComplianceViewProps) {
  const headerStatus = getHeaderStatus(state);
  const rootClassName = [styles.page, className].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Compliance</h1>
          <p className={styles.subtitle}>
            Prepared findings across mandatory gaps, unauthorized routes,
            review/rework, incomplete cases, and evidence gaps.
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
          title={state.title ?? 'No compliance findings yet'}
          description={
            state.description ??
            'Import a process event log workbook on the Imports page to inspect categorized findings, evidence completeness, and case drilldowns.'
          }
          action={{ label: 'Go to Imports', href: importHref }}
        />
      ) : null}

      {state.status === 'loading' ? (
        <LoadingState
          variant="panel"
          label={state.label ?? 'Loading compliance findings…'}
          description={
            state.description ??
            'Preparing category counts, denominators, and finding records.'
          }
          rows={5}
        />
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title={state.title ?? 'Unable to load compliance findings'}
          message={state.message}
          code={state.code}
          details={state.details}
          onRetry={state.onRetry}
          action={{ label: 'Go to Imports', href: importHref }}
        />
      ) : null}

      {state.status === 'ready' ? (
        <PopulatedCompliance data={state.data} getCaseHref={getCaseHref} />
      ) : null}
    </div>
  );
}
