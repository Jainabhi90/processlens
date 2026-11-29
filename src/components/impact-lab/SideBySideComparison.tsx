'use client';

import React from 'react';
import type { SimulationResult } from '@/contracts/handoff';
import type { ImpactScenario } from './types';
import {
  toScenarioComparisonRow,
  formatMinutes,
  formatPercent,
  formatSignedDelta,
  generateComparisonCsv,
  generateComparisonJson,
  triggerFileDownload,
} from './adapters';

interface SideBySideComparisonProps {
  scenarios: ImpactScenario[];
  results: Record<string, SimulationResult>;
  datasetId: string;
  activeScenarioId: string;
  onSelectScenario: (scenarioId: string) => void;
}

export function SideBySideComparison({
  scenarios,
  results,
  datasetId,
  activeScenarioId,
  onSelectScenario,
}: SideBySideComparisonProps) {
  // Build comparison rows for all scenarios that have results
  const rows = scenarios
    .filter((s) => Boolean(results[s.id]))
    .map((s) => toScenarioComparisonRow(s, results[s.id]));

  if (rows.length === 0) {
    return (
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '2.5rem',
          textAlign: 'center',
          color: '#64748b',
        }}
      >
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>
          No Simulated Scenarios to Compare
        </h3>
        <p style={{ margin: 0, fontSize: '0.875rem' }}>
          Run what-if simulations on one or more scenarios to view a multi-scenario comparison matrix.
        </p>
      </div>
    );
  }

  // Find baseline from first available result
  const firstResult = results[scenarios[0].id] ?? Object.values(results)[0];
  const baseline = firstResult.baseline;

  const handleDownloadCsv = () => {
    const csvContent = generateComparisonCsv(rows, datasetId);
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerFileDownload(csvContent, `processlens-impact-comparison-${datasetId}-${dateStr}.csv`, 'text/csv');
  };

  const handleDownloadJson = () => {
    const jsonContent = generateComparisonJson(scenarios, results, datasetId);
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerFileDownload(jsonContent, `processlens-impact-comparison-${datasetId}-${dateStr}.json`, 'application/json');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header with Download Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Side-by-Side Scenario Comparison
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Cross-evaluate multi-intervention tradeoffs, duration compaction, and compliance eligibility across {rows.length} simulated scenario{rows.length === 1 ? '' : 's'}.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleDownloadCsv}
            style={{
              padding: '6px 14px',
              fontSize: '0.8rem',
              fontWeight: 650,
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            📥 Download CSV Summary
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            style={{
              padding: '6px 14px',
              fontSize: '0.8rem',
              fontWeight: 650,
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            📋 Download JSON
          </button>
        </div>
      </div>

      {/* Comparison Matrix Table */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '12px 14px', minWidth: 200, fontWeight: 700, color: '#0f172a' }}>
                  Metric / Dimension
                </th>
                <th
                  style={{
                    padding: '12px 14px',
                    minWidth: 160,
                    fontWeight: 700,
                    color: '#475569',
                    background: '#f1f5f9',
                    borderLeft: '1px solid #e2e8f0',
                  }}
                >
                  Baseline (Measured)
                </th>
                {rows.map((r) => {
                  const isActive = r.scenarioId === activeScenarioId;
                  return (
                    <th
                      key={r.scenarioId}
                      style={{
                        padding: '12px 14px',
                        minWidth: 180,
                        fontWeight: 700,
                        color: isActive ? '#0f172a' : '#334155',
                        background: isActive ? '#f0fdf4' : '#ffffff',
                        borderLeft: '1px solid #e2e8f0',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span>{r.scenarioName}</span>
                        {isActive && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#15803d' }}>
                            ● Active Scenario
                          </span>
                        )}
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => onSelectScenario(r.scenarioId)}
                            style={{
                              alignSelf: 'flex-start',
                              padding: '2px 6px',
                              fontSize: '0.7rem',
                              border: '1px solid #cbd5e1',
                              borderRadius: 4,
                              background: '#ffffff',
                              cursor: 'pointer',
                              marginTop: '2px',
                            }}
                          >
                            Set Active
                          </button>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {/* Interventions Applied */}
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <td style={{ padding: '10px 14px', fontWeight: 650, color: '#334155' }}>
                  Interventions Applied
                </td>
                <td style={{ padding: '10px 14px', color: '#64748b', borderLeft: '1px solid #e2e8f0' }}>
                  None (Historical source)
                </td>
                {rows.map((r) => (
                  <td key={r.scenarioId} style={{ padding: '10px 14px', fontSize: '0.8rem', color: '#0f172a', borderLeft: '1px solid #e2e8f0' }}>
                    {r.interventionsSummary}
                  </td>
                ))}
              </tr>

              {/* Median Elapsed Time */}
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  Median Elapsed Time
                </td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#334155', borderLeft: '1px solid #e2e8f0' }}>
                  {formatMinutes(baseline.elapsed.median)}
                </td>
                {rows.map((r) => {
                  const delta = formatSignedDelta(r.deltaMedianMin);
                  return (
                    <td key={r.scenarioId} style={{ padding: '10px 14px', borderLeft: '1px solid #e2e8f0' }}>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>
                        {formatMinutes(r.projectedMedianMin)}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: delta.color, fontWeight: 600 }}>
                        {delta.text} ({r.medianReductionPercent ? `-${formatPercent(r.medianReductionPercent)}` : '0%'})
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* Mean Elapsed Time */}
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  Mean Elapsed Time
                </td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#334155', borderLeft: '1px solid #e2e8f0' }}>
                  {formatMinutes(baseline.elapsed.mean)}
                </td>
                {rows.map((r) => {
                  const delta = formatSignedDelta(r.deltaMeanMin);
                  return (
                    <td key={r.scenarioId} style={{ padding: '10px 14px', borderLeft: '1px solid #e2e8f0' }}>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>
                        {formatMinutes(r.projectedMeanMin)}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: delta.color, fontWeight: 600 }}>
                        {delta.text} ({r.meanReductionPercent ? `-${formatPercent(r.meanReductionPercent)}` : '0%'})
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* Total Queue Saved */}
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#15803d' }}>
                  Total Queue Time Saved
                </td>
                <td style={{ padding: '10px 14px', color: '#64748b', borderLeft: '1px solid #e2e8f0' }}>
                  0.0 min (0%)
                </td>
                {rows.map((r) => (
                  <td key={r.scenarioId} style={{ padding: '10px 14px', borderLeft: '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, color: '#15803d' }}>
                      {r.queueTimeSavedMin !== null ? `${formatMinutes(r.queueTimeSavedMin)} saved` : 'N/A'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 600 }}>
                      -{formatPercent(r.queueReductionPercent)} queue reduction
                    </div>
                  </td>
                ))}
              </tr>

              {/* Total Queue Remaining */}
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 14px', color: '#475569' }}>
                  Remaining Queue Duration
                </td>
                <td style={{ padding: '10px 14px', color: '#475569', borderLeft: '1px solid #e2e8f0' }}>
                  {formatMinutes(baseline.totalQueueMin)}
                </td>
                {rows.map((r) => (
                  <td key={r.scenarioId} style={{ padding: '10px 14px', color: '#475569', borderLeft: '1px solid #e2e8f0' }}>
                    {formatMinutes(r.projectedTotalQueueMin)}
                  </td>
                ))}
              </tr>

              {/* P90 Elapsed Time */}
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 14px', color: '#475569' }}>
                  P90 Delay Threshold
                </td>
                <td style={{ padding: '10px 14px', color: '#475569', borderLeft: '1px solid #e2e8f0' }}>
                  {formatMinutes(baseline.elapsed.p90)}
                </td>
                {rows.map((r) => (
                  <td key={r.scenarioId} style={{ padding: '10px 14px', color: '#0f172a', borderLeft: '1px solid #e2e8f0' }}>
                    {formatMinutes(r.projectedP90Min)}
                  </td>
                ))}
              </tr>

              {/* Eligible Cases */}
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 14px', color: '#475569' }}>
                  Eligible Case Population
                </td>
                <td style={{ padding: '10px 14px', color: '#475569', borderLeft: '1px solid #e2e8f0' }}>
                  {baseline.sampleSize} / {baseline.sampleSize} (100%)
                </td>
                {rows.map((r) => (
                  <td key={r.scenarioId} style={{ padding: '10px 14px', color: '#0f172a', borderLeft: '1px solid #e2e8f0' }}>
                    {r.eligibleCaseCount} / {r.totalCases} ({formatPercent(r.eligibleRatio * 100)})
                  </td>
                ))}
              </tr>

              {/* Excluded Cases via Compliance Guard */}
              <tr>
                <td style={{ padding: '10px 14px', color: '#475569' }}>
                  Excluded / Guarded Cases
                </td>
                <td style={{ padding: '10px 14px', color: '#64748b', borderLeft: '1px solid #e2e8f0' }}>
                  0 cases
                </td>
                {rows.map((r) => (
                  <td key={r.scenarioId} style={{ padding: '10px 14px', borderLeft: '1px solid #e2e8f0' }}>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontSize: '0.75rem',
                        fontWeight: 650,
                        background: r.rejectedCaseCount > 0 ? '#fef3c7' : '#f0fdf4',
                        color: r.rejectedCaseCount > 0 ? '#92400e' : '#166534',
                      }}
                    >
                      {r.rejectedCaseCount} excluded
                    </span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
