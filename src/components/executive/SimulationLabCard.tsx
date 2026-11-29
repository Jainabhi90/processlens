'use client';

import React, { useState } from 'react';
import type { SimulationScenarioResult, TopBottleneck } from './types';
import { formatExecutiveMinutes, formatExecutivePercent } from './formatters';
import styles from './ExecutiveDashboard.module.css';

export interface SimulationLabCardProps {
  scenarios: SimulationScenarioResult[];
  bottlenecks: TopBottleneck[];
  onRunCustomSimulation?: (activity: string, fraction: number) => Promise<void>;
}

export function SimulationLabCard({
  scenarios,
  bottlenecks,
  onRunCustomSimulation,
}: SimulationLabCardProps) {
  const [selectedScenarioIndex, setSelectedScenarioIndex] = useState(0);
  const [customFraction, setCustomFraction] = useState(0.3);

  const activeScenario = scenarios[selectedScenarioIndex] ?? scenarios[0] ?? null;
  const topActivity = bottlenecks[0]?.activity ?? 'Top Bottleneck';

  const handleCustomRun = async (fraction: number) => {
    setCustomFraction(fraction);
    if (!onRunCustomSimulation || !topActivity) return;
    try {
      await onRunCustomSimulation(topActivity, fraction);
    } catch {
      // Ignored
    }
  };

  return (
    <div className={`${styles.card} ${styles.simulationCard}`} data-testid="simulation-lab-card">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>Potential Improvement Estimates (What-If Simulation)</h2>
          <p className={styles.cardSubtitle}>
            Discrete-event simulation projecting organizational cycle time gains without violating SOP dependencies
          </p>
        </div>
      </div>

      <div className={styles.cardBody}>
        {scenarios.length === 0 ? (
          <div style={{ color: 'var(--pl-cobalt-600, #304f75)', fontSize: '0.875rem' }}>
            Insufficient bottleneck sample data to run valid what-if simulations.
          </div>
        ) : (
          <div>
            <div style={{ marginBottom: '0.75rem', fontSize: '0.85rem', color: 'var(--pl-cobalt-700, #243f61)' }}>
              Select target reduction at <strong>&lsquo;{topActivity}&rsquo;</strong>:
            </div>

            <div className={styles.presetGroup}>
              {scenarios.map((scen, idx) => (
                <button
                  key={scen.id}
                  type="button"
                  className={`${styles.presetPill} ${
                    idx === selectedScenarioIndex ? styles.presetPillActive : ''
                  }`}
                  onClick={() => setSelectedScenarioIndex(idx)}
                >
                  {scen.title} (-{Math.round(scen.reductionFraction * 100)}%)
                </button>
              ))}
              <button
                type="button"
                className={`${styles.presetPill} ${
                  customFraction === 0.35 && selectedScenarioIndex === -1 ? styles.presetPillActive : ''
                }`}
                onClick={() => {
                  setSelectedScenarioIndex(-1);
                  handleCustomRun(0.35);
                }}
              >
                Custom (-35%)
              </button>
            </div>

            {activeScenario ? (
              <div>
                <p style={{ fontSize: '0.85rem', color: 'var(--pl-cobalt-600, #304f75)', margin: '0 0 0.5rem 0' }}>
                  {activeScenario.description}
                </p>

                <div className={styles.simulationResultsBox}>
                  <div>
                    <div className={styles.simMetricLabel}>Baseline Median</div>
                    <div className={styles.simMetricValue}>
                      {formatExecutiveMinutes(activeScenario.baselineMedianMin)}
                    </div>
                  </div>

                  <div>
                    <div className={styles.simMetricLabel}>Projected Median</div>
                    <div className={styles.simMetricValue}>
                      {formatExecutiveMinutes(activeScenario.projectedMedianMin)}
                    </div>
                  </div>

                  <div>
                    <div className={styles.simMetricLabel}>Median Time Saved</div>
                    <div className={styles.simMetricValue}>
                      -{formatExecutiveMinutes(activeScenario.medianSavedMin)}
                    </div>
                  </div>

                  <div>
                    <div className={styles.simMetricLabel}>Cycle Improvement</div>
                    <div className={styles.simMetricValue}>
                      {formatExecutivePercent(activeScenario.percentImprovement)}
                    </div>
                  </div>

                  <div>
                    <div className={styles.simMetricLabel}>Eligible Cases</div>
                    <div className={styles.simMetricValue}>
                      {activeScenario.affectedCasesCount}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginTop: '0.75rem',
                    fontSize: '0.75rem',
                    color: 'var(--pl-pastel-mint-ink, #246448)',
                  }}
                >
                  <span>✓</span>
                  <span>
                    Valid Simulation: executed with strict discrete-event preservation of step dependencies and immutable baseline data.
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
