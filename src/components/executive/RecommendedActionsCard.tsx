'use client';

import React from 'react';
import type { EvidenceBackedAction } from './types';
import styles from './ExecutiveDashboard.module.css';

export interface RecommendedActionsCardProps {
  actions: EvidenceBackedAction[];
}

export function RecommendedActionsCard({ actions }: RecommendedActionsCardProps) {
  return (
    <div id="recommended-actions-card" className={styles.card} data-testid="recommended-actions-card">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>Evidence-Backed Recommended Actions</h2>
          <p className={styles.cardSubtitle}>
            Specific, non-generic management interventions anchored directly in verified process evidence
          </p>
        </div>
      </div>

      <div className={styles.cardBody}>
        {actions.length === 0 ? (
          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.875rem' }}>
            No immediate management interventions required.
          </div>
        ) : (
          <div className={styles.itemList}>
            {actions.map((act) => (
              <div key={act.id} className={styles.itemRow}>
                <div className={styles.itemMain}>
                  <div className={styles.itemTitleRow}>
                    <span
                      className={
                        act.urgency === 'Immediate'
                          ? styles.badgeCritical
                          : act.urgency === 'Short-Term'
                          ? styles.badgeWarning
                          : styles.badgeInfo
                      }
                    >
                      {act.urgency.toUpperCase()}
                    </span>
                    <span className={styles.itemTitle}>{act.actionTitle}</span>
                  </div>

                  <div className={styles.itemDescription} style={{ margin: '0.25rem 0' }}>
                    {act.executiveRationale}
                  </div>

                  <div
                    style={{
                      background: 'var(--pl-surface-subtle, #f8fafc)',
                      border: '1px solid rgba(0, 0, 0, 0.05)',
                      borderRadius: '6px',
                      padding: '0.5rem 0.75rem',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      fontSize: '0.75rem',
                    }}
                  >
                    <span style={{ fontWeight: 600, color: 'var(--pl-cobalt-700, #243f61)' }}>
                      Evidence Anchors:
                    </span>
                    {act.evidenceAnchors.map((anchor, idx) => (
                      <span key={idx} style={{ color: 'var(--pl-obsidian-900, #1b293c)' }}>
                        <strong>{anchor.label}:</strong> {anchor.value}
                      </span>
                    ))}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.75rem',
                      color: 'var(--pl-pastel-mint-ink, #246448)',
                      marginTop: '0.35rem',
                      fontWeight: 600,
                    }}
                  >
                    <span>🎯 Expected Impact: {act.expectedImpact}</span>
                    <span style={{ color: 'var(--pl-cobalt-600, #304f75)' }}>
                      Owner: {act.operationalOwner}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
