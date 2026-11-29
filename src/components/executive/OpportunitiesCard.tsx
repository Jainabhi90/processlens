'use client';

import React from 'react';
import type { PrioritizedOpportunity } from './types';
import styles from './ExecutiveDashboard.module.css';

export interface OpportunitiesCardProps {
  opportunities: PrioritizedOpportunity[];
  onSelectOpportunity: (opportunity: PrioritizedOpportunity) => void;
}

export function OpportunitiesCard({
  opportunities,
  onSelectOpportunity,
}: OpportunitiesCardProps) {
  return (
    <div className={styles.card} data-testid="opportunities-card">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>Prioritized Improvement Opportunities</h2>
          <p className={styles.cardSubtitle}>
            Investigative priorities with assumed queue-reduction scenarios. Estimates are not measured outcomes.
          </p>
        </div>
      </div>

      <div className={styles.cardBody}>
        {opportunities.length === 0 ? (
          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.875rem' }}>
            No priority opportunities found for current cohort parameters.
          </div>
        ) : (
          <div className={styles.itemList}>
            {opportunities.map((opp) => (
              <div key={opp.id} className={styles.itemRow}>
                <div className={styles.itemMain}>
                  <div className={styles.itemTitleRow}>
                    <span
                      className={
                        opp.priorityRank === 'P1'
                          ? styles.badgeP1
                          : opp.priorityRank === 'P2'
                          ? styles.badgeP2
                          : styles.badgeP3
                      }
                    >
                      {opp.priorityRank}
                    </span>
                    <span className={styles.itemTitle}>{opp.title}</span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--pl-cobalt-500, #42678d)' }}>
                      • {opp.category}
                    </span>
                  </div>

                  <div className={styles.itemDescription}>{opp.description}</div>

                  <div
                    style={{
                      display: 'flex',
                      gap: '0.75rem',
                      fontSize: '0.75rem',
                      color: 'var(--pl-cobalt-600, #304f75)',
                      marginTop: '0.2rem',
                    }}
                  >
                    <span>Feasibility: <strong>{opp.feasibility}</strong></span>
                    <span>Risk: <strong>{opp.riskLevel}</strong></span>
                    <span>Affected Volume: <strong>{opp.affectedCasesCount} cases</strong></span>
                  </div>
                </div>

                <div className={styles.itemActionArea}>
                  <span style={{ fontSize: '1rem', fontWeight: 800, color: '#0d9488' }}>
                    {opp.estimatedCycleTimeReductionMin > 0 ? `-${opp.estimatedCycleTimeReductionMin} min` : 'Not quantified'}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--pl-cobalt-500, #42678d)' }}>
                    {opp.estimatedCycleTimeReductionMin > 0 ? `${opp.percentageReduction}% scenario estimate` : 'No causal saving established'}
                  </span>
                  {opp.eligibleCaseIds.length > 0 ? (
                    <button
                      type="button"
                      className={styles.drilldownButton}
                      onClick={() => onSelectOpportunity(opp)}
                    >
                      Inspect Cases →
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
