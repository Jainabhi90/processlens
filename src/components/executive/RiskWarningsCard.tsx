'use client';

import React from 'react';
import Link from 'next/link';
import type { HistoricalRiskWarning } from './types';
import styles from './ExecutiveDashboard.module.css';

export interface RiskWarningsCardProps {
  risks: HistoricalRiskWarning[];
}

export function RiskWarningsCard({ risks }: RiskWarningsCardProps) {
  return (
    <div className={styles.card} data-testid="risk-warnings-card">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>Historical Risk & Delay Warnings</h2>
          <p className={styles.cardSubtitle}>
            Active-case warning heuristics based on current cohort durations. Scores are not calibrated breach probabilities.
          </p>
        </div>
      </div>

      <div className={styles.cardBody}>
        {risks.length === 0 ? (
          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.875rem' }}>
            No active cases triggered the current warning rules. This does not establish SLA compliance.
          </div>
        ) : (
          <div className={styles.itemList}>
            {risks.map((risk) => (
              <div key={risk.caseId} className={styles.itemRow}>
                <div className={styles.itemMain}>
                  <div className={styles.itemTitleRow}>
                    <span
                      className={
                        risk.severity === 'critical'
                          ? styles.badgeCritical
                          : risk.severity === 'warning'
                          ? styles.badgeWarning
                          : styles.badgeInfo
                      }
                    >
                      {risk.severity.toUpperCase()}
                    </span>
                    <Link
                      href={`/cases/${encodeURIComponent(risk.caseId)}`}
                      className={styles.caseRowId}
                      style={{ fontSize: '0.95rem' }}
                    >
                      {risk.caseId}
                    </Link>
                    <span style={{ fontSize: '0.75rem', color: 'var(--pl-cobalt-500, #42678d)' }}>
                      • {risk.priority} Priority • {risk.complexity} Complexity
                    </span>
                  </div>

                  <div className={styles.itemDescription} style={{ color: '#991b1b', fontWeight: 500 }}>
                    ⚠️ {risk.primaryRiskFactor}
                  </div>

                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--pl-cobalt-700, #243f61)',
                      marginTop: '0.2rem',
                    }}
                  >
                    <strong>Action:</strong> {risk.recommendedIntervention}
                  </div>
                </div>

                <div className={styles.itemActionArea}>
                  <span style={{ fontSize: '1rem', fontWeight: 800, color: '#e11d48' }}>
                    {Math.round(risk.breachProbability * 100)}/100
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--pl-cobalt-500, #42678d)' }}>
                    Heuristic score
                  </span>
                  <Link
                    href={`/cases/${encodeURIComponent(risk.caseId)}`}
                    className={styles.drilldownButton}
                  >
                    View Case →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
