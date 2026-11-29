'use client';

import React from 'react';
import type { CriticalComplianceFinding } from './types';
import styles from './ExecutiveDashboard.module.css';

export interface CriticalComplianceCardProps {
  findings: CriticalComplianceFinding[];
  onSelectFinding: (finding: CriticalComplianceFinding) => void;
}

export function CriticalComplianceCard({
  findings,
  onSelectFinding,
}: CriticalComplianceCardProps) {
  return (
    <div className={styles.card} data-testid="critical-compliance-card">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>Critical Compliance Findings</h2>
          <p className={styles.cardSubtitle}>
            Mandatory control gaps, unauthorized detours, and process anomalies requiring governance action
          </p>
        </div>
      </div>

      <div className={styles.cardBody}>
        {findings.length === 0 ? (
          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.875rem' }}>
            No critical compliance gaps detected for the active cohort.
          </div>
        ) : (
          <div className={styles.itemList}>
            {findings.map((finding) => (
              <div key={finding.id} className={styles.itemRow}>
                <div className={styles.itemMain}>
                  <div className={styles.itemTitleRow}>
                    <span
                      className={
                        finding.severity === 'critical'
                          ? styles.badgeCritical
                          : finding.severity === 'warning'
                          ? styles.badgeWarning
                          : styles.badgeInfo
                      }
                    >
                      {finding.severity.toUpperCase()}
                    </span>
                    <span className={styles.itemTitle}>{finding.title}</span>
                    <code style={{ fontSize: '0.75rem', color: 'var(--pl-cobalt-600, #304f75)' }}>
                      {finding.ruleId}
                    </code>
                  </div>
                  <div className={styles.itemDescription}>{finding.description}</div>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--pl-pastel-mint-ink, #246448)',
                      marginTop: '0.2rem',
                    }}
                  >
                    <strong>Recommended Remediation:</strong> {finding.recommendedControlRemedy}
                  </div>
                </div>

                <div className={styles.itemActionArea}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--pl-obsidian-950, #172338)' }}>
                    {finding.affectedCasesCount} {finding.affectedCasesCount === 1 ? 'case' : 'cases'}
                  </span>
                  <button
                    type="button"
                    className={styles.drilldownButton}
                    onClick={() => onSelectFinding(finding)}
                  >
                    Inspect Cases →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
