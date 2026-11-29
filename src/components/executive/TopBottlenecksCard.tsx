'use client';

import React from 'react';
import type { TopBottleneck } from './types';
import styles from './ExecutiveDashboard.module.css';

export interface TopBottlenecksCardProps {
  bottlenecks: TopBottleneck[];
  onSelectBottleneck: (bottleneck: TopBottleneck) => void;
}

export function TopBottlenecksCard({
  bottlenecks,
  onSelectBottleneck,
}: TopBottlenecksCardProps) {
  return (
    <div className={styles.card} data-testid="top-bottlenecks-card">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>Top Operational Bottlenecks</h2>
          <p className={styles.cardSubtitle}>
            Activities generating the highest cumulative queue friction and employee waiting time
          </p>
        </div>
      </div>

      <div className={styles.cardBody}>
        {bottlenecks.length === 0 ? (
          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.875rem' }}>
            No operational bottlenecks identified in active cohort.
          </div>
        ) : (
          <div className={styles.itemList}>
            {bottlenecks.map((b) => {
              const totalTime = b.meanWaitMin + b.meanProcessMin;
              const waitPct = totalTime > 0 ? (b.meanWaitMin / totalTime) * 100 : 50;
              const processPct = 100 - waitPct;

              return (
                <div key={b.activity} className={styles.itemRow}>
                  <div className={styles.itemMain}>
                    <div className={styles.itemTitleRow}>
                      <span className={styles.bottleneckRankBadge}>{b.rank}</span>
                      <span className={styles.itemTitle}>{b.activity}</span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--pl-cobalt-500, #42678d)' }}>
                        ({b.sampleCount} cases)
                      </span>
                    </div>

                    <div className={styles.comparisonBarContainer}>
                      <div className={styles.barTrack}>
                        <div
                          className={styles.barWait}
                          style={{ width: `${waitPct}%` }}
                          title={`Wait: ${b.meanWaitMin} min`}
                        />
                        <div
                          className={styles.barProcess}
                          style={{ width: `${processPct}%` }}
                          title={`Process: ${b.meanProcessMin} min`}
                        />
                      </div>
                      <span className={styles.barLegend}>
                        Wait: <strong>{b.meanWaitMin} min</strong> | Process: {b.meanProcessMin} min
                      </span>
                    </div>

                    {b.rootCauseHighlight ? (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: '#b45309',
                          marginTop: '0.2rem',
                          fontWeight: 500,
                        }}
                      >
                        ⚡ Root Cause Factor: {b.rootCauseHighlight}
                      </div>
                    ) : null}
                  </div>

                  <div className={styles.itemActionArea}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#e11d48' }}>
                      {b.cumulativeWaitHours} hrs wait
                    </span>
                    <button
                      type="button"
                      className={styles.drilldownButton}
                      onClick={() => onSelectBottleneck(b)}
                    >
                      Inspect Cases →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
