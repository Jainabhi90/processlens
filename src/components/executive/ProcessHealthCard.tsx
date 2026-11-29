'use client';

import React, { useState } from 'react';
import { StatusLabel } from '@/components/workspace/StatusLabel';
import type { ProcessHealthSummary } from './types';
import {
  formatExecutiveCount,
  formatExecutiveMinutes,
  formatExecutivePercent,
} from './formatters';
import styles from './ExecutiveDashboard.module.css';

export interface ProcessHealthCardProps {
  health: ProcessHealthSummary;
}

export function ProcessHealthCard({ health }: ProcessHealthCardProps) {
  const [showAudit, setShowAudit] = useState(false);

  return (
    <div className={styles.card} data-testid="process-health-card">
      <div className={styles.cardHeader}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.2rem' }}>
            <h2 className={styles.cardTitle}>Overall Process Health</h2>
            <span className={styles.heuristicBadge}>Custom Composite Heuristic</span>
          </div>
          <p className={styles.cardSubtitle}>
            Custom weighted index: 40% Compliance + 35% Cohort Pacing + 25% Flow Efficiency. Weights are chosen heuristics.
          </p>
        </div>
        <StatusLabel tone={health.statusTone} label={health.statusLabel} />
      </div>

      <div className={styles.cardBody}>
        <div className={styles.healthHero}>
          <div className={styles.scoreBanner}>
            <div className={styles.scoreCircle}>
              <span className={styles.scoreValue}>{health.overallScore}</span>
              <span className={styles.scoreMax}>/ 100</span>
            </div>
            <div className={styles.scoreMeta}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className={styles.scoreStatusTitle}>
                  {health.statusLabel} Health Index
                </span>
                <span className={styles.scoreFormulaBadge}>
                  round(0.40 × Conf + 0.35 × Pace + 0.25 × Flow)
                </span>
              </div>
              <span className={styles.scoreExplanation}>
                Evaluated across {formatExecutiveCount(health.totalCases)} cases using empirical dataset measurements: {health.conformantCases} cases ({health.conformanceRatePercent}%) strictly conformant.
                {health.casesWithMandatoryGaps > 0
                  ? ` ${health.casesWithMandatoryGaps} cases have mandatory control gaps.`
                  : ' Zero mandatory control breaches.'}
              </span>
            </div>
          </div>

          <div className={styles.metricGrid}>
            <div className={styles.metricItem}>
              <span className={styles.metricLabel}>Conformance Rate</span>
              <span className={styles.metricValue}>
                {formatExecutivePercent(health.conformanceRatePercent)}
              </span>
              <span className={styles.metricSub}>
                {health.conformantCases} / {health.totalCases} cases
              </span>
            </div>

            <div className={styles.metricItem}>
              <span className={styles.metricLabel}>Control Integrity</span>
              <span className={styles.metricValue}>
                {formatExecutivePercent(health.mandatoryControlIntegrityPercent)}
              </span>
              <span className={styles.metricSub}>
                {health.totalCases - health.casesWithMandatoryGaps} / {health.totalCases} unbreached
              </span>
            </div>

            <div className={styles.metricItem}>
              <span className={styles.metricLabel}>Median Cycle Time</span>
              <span className={styles.metricValue}>
                {formatExecutiveMinutes(health.medianCycleTimeMin)}
              </span>
              <span className={styles.metricSub}>
                P90: {formatExecutiveMinutes(health.p90CycleTimeMin)}
              </span>
            </div>

            <div className={styles.metricItem}>
              <span className={styles.metricLabel}>Within Cohort Delay Threshold</span>
              <span className={styles.metricValue}>
                {formatExecutivePercent(health.onTimeCompletionRatePercent)}
              </span>
              <span className={styles.metricSub}>
                {health.completedCases} completed cases
              </span>
            </div>

            <div className={styles.metricItem}>
              <span className={styles.metricLabel}>Flow Efficiency</span>
              <span className={styles.metricValue}>
                {formatExecutivePercent(health.flowEfficiencyPercent)}
              </span>
              <span className={styles.metricSub}>
                {health.frictionRatio ? `${health.frictionRatio}x queue friction` : 'Active work vs wait'}
              </span>
            </div>
          </div>

          <div className={styles.auditAccordion}>
            <button
              type="button"
              className={styles.auditToggle}
              onClick={() => setShowAudit(!showAudit)}
              aria-expanded={showAudit}
            >
              <span>Audit Trail & Transparent Calculations</span>
              <span>{showAudit ? '▲ Hide' : '▼ View Breakdown'}</span>
            </button>

            {showAudit ? (
              <div className={styles.auditContent}>
                <div className={styles.auditFormulaBox}>
                  <strong>Composite Formula:</strong> {health.auditTrail.overallFormula}
                </div>

                <table className={styles.auditTable}>
                  <thead>
                    <tr>
                      <th>Factor</th>
                      <th>Weight</th>
                      <th>Score</th>
                      <th>Formula & Measurement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {health.auditTrail.factors.map((factor) => (
                      <tr key={factor.name}>
                        <td>
                          <strong>{factor.name}</strong>
                          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.75rem' }}>
                            {factor.description}
                          </div>
                        </td>
                        <td>{factor.weightPercent}%</td>
                        <td>
                          <strong>{factor.score}</strong>
                        </td>
                        <td>
                          <code>{factor.formula}</code>
                          <div style={{ fontSize: '0.75rem', marginTop: '2px' }}>
                            Numerator: {factor.numerator} | Denominator: {factor.denominator}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {health.auditTrail.dataQualityNotes.length > 0 ? (
                  <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.75rem' }}>
                    <strong>Integrity Guarantee:</strong> {health.auditTrail.dataQualityNotes.join(' ')}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
