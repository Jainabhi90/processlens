'use client';

import React, { useState } from 'react';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import { StatMetricCard } from './StatMetricCard';

interface BottleneckDashboardProps {
  analytics: ProcessAnalyticsSummary;
  datasetLabel?: string;
}

export function BottleneckDashboard({
  analytics,
  datasetLabel,
}: BottleneckDashboardProps) {
  const [rankingMode, setRankingMode] = useState<'average' | 'cumulative' | 'p90'>('average');
  const [selectedGrouping, setSelectedGrouping] = useState<
    'byDepartment' | 'byPriority' | 'byComplexity' | 'bySite' | 'byChannel'
  >('byDepartment');

  const { elapsed, activities, rankings, groupings, totalCases } = analytics;

  const currentRankings =
    rankingMode === 'average'
      ? rankings.byAverageWait.map((r) => ({
          activity: r.activity,
          value: r.meanWait,
          sampleCount: r.sampleCount,
          unit: 'min avg wait',
        }))
      : rankingMode === 'cumulative'
        ? rankings.byCumulativeWait.map((r) => ({
            activity: r.activity,
            value: r.totalWait,
            sampleCount: r.sampleCount,
            unit: 'min total wait',
          }))
        : rankings.byP90Wait.map((r) => ({
            activity: r.activity,
            value: r.p90Wait,
            sampleCount: r.sampleCount,
            unit: 'min p90 wait',
          }));

  const activeGroupings = groupings[selectedGrouping] ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Overview Cards */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Case Elapsed Durations ({totalCases} Total Cases)
          </h3>
          {datasetLabel && (
            <span style={{ fontSize: '0.8rem', color: '#64748b', background: '#f8fafc', padding: '3px 8px', borderRadius: 4, border: '1px solid #e2e8f0' }}>
              {datasetLabel}
            </span>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          <StatMetricCard
            title="Final Completed Duration"
            stats={elapsed.finalElapsed}
            unit="min"
            limitationNote="Measured from case start to verified completion status."
          />
          <StatMetricCard
            title="Observed (In-Progress) Duration"
            stats={elapsed.observedElapsed}
            unit="min"
            limitationNote="Measured from case start to most recently recorded event timestamp."
          />
        </div>
      </div>

      {/* Bottleneck Rankings Section */}
      <div style={{ padding: '1rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Activity Bottleneck Rankings
            </h3>
            <p style={{ margin: '2px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Ranked independently without combining disparate timing metrics.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {(['average', 'cumulative', 'p90'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setRankingMode(mode)}
                style={{
                  padding: '5px 10px',
                  fontSize: '0.8rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: rankingMode === mode ? '#0f172a' : '#ffffff',
                  color: rankingMode === mode ? '#ffffff' : '#0f172a',
                  cursor: 'pointer',
                  fontWeight: 500,
                  textTransform: 'capitalize',
                }}
              >
                By {mode} Wait
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
                <th style={{ padding: '8px 12px' }}>Rank</th>
                <th style={{ padding: '8px 12px' }}>Activity</th>
                <th style={{ padding: '8px 12px' }}>Metric Value</th>
                <th style={{ padding: '8px 12px' }}>Sample Count</th>
                <th style={{ padding: '8px 12px' }}>Wait Excluded</th>
                <th style={{ padding: '8px 12px' }}>Rework Frequency</th>
              </tr>
            </thead>
            <tbody>
              {currentRankings.map((r, idx) => {
                const act = activities[r.activity];
                return (
                  <tr key={r.activity} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>#{idx + 1}</td>
                    <td style={{ padding: '8px 12px', fontWeight: 500, color: '#1e293b' }}>{r.activity}</td>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: '#dc2626' }}>
                      {r.value} {r.unit}
                    </td>
                    <td style={{ padding: '8px 12px' }}>{r.sampleCount}</td>
                    <td style={{ padding: '8px 12px', color: '#64748b' }}>
                      {act ? act.wait.excludedCount : 0}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      {act ? `${act.reworkFrequency}% (${act.reworkCaseCount} cases)` : '0%'}
                    </td>
                  </tr>
                );
              })}
              {currentRankings.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '12px', textAlign: 'center', color: '#64748b' }}>
                    No activity bottleneck metrics available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cohort Grouped Analytics Section */}
      <div style={{ padding: '1rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Cohort Duration & Bottleneck Breakdown
            </h3>
            <p style={{ margin: '2px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Analyze performance grouped by organizational and case attributes.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {[
              { key: 'byDepartment', label: 'Department' },
              { key: 'byPriority', label: 'Priority' },
              { key: 'byComplexity', label: 'Complexity' },
              { key: 'bySite', label: 'Site' },
              { key: 'byChannel', label: 'Channel' },
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedGrouping(key as typeof selectedGrouping)}
                style={{
                  padding: '4px 8px',
                  fontSize: '0.8rem',
                  borderRadius: 4,
                  border: '1px solid #cbd5e1',
                  background: selectedGrouping === key ? '#0f172a' : '#ffffff',
                  color: selectedGrouping === key ? '#ffffff' : '#0f172a',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
                <th style={{ padding: '8px 12px' }}>Cohort Group</th>
                <th style={{ padding: '8px 12px' }}>Cases</th>
                <th style={{ padding: '8px 12px' }}>Mean Elapsed</th>
                <th style={{ padding: '8px 12px' }}>Median Elapsed</th>
                <th style={{ padding: '8px 12px' }}>P90 Elapsed</th>
                <th style={{ padding: '8px 12px' }}>Primary Bottleneck</th>
              </tr>
            </thead>
            <tbody>
              {activeGroupings.map((g) => {
                const el = g.elapsed.finalElapsed.count > 0 ? g.elapsed.finalElapsed : g.elapsed.observedElapsed;
                return (
                  <tr key={g.groupKey} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>{g.groupKey}</td>
                    <td style={{ padding: '8px 12px' }}>{g.caseCount}</td>
                    <td style={{ padding: '8px 12px' }}>{el.mean !== null ? `${el.mean} min` : 'N/A'}</td>
                    <td style={{ padding: '8px 12px' }}>{el.median !== null ? `${el.median} min` : 'N/A'}</td>
                    <td style={{ padding: '8px 12px' }}>{el.p90 !== null ? `${el.p90} min` : 'N/A'}</td>
                    <td style={{ padding: '8px 12px', color: g.topBottleneck ? '#dc2626' : '#64748b' }}>
                      {g.topBottleneck ? `${g.topBottleneck.activity} (${g.topBottleneck.meanWait} min avg wait)` : 'None'}
                    </td>
                  </tr>
                );
              })}
              {activeGroupings.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '12px', textAlign: 'center', color: '#64748b' }}>
                    No grouping data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Root Cause & Delay Investigation Section (AR-03) */}
      {analytics.rootCause && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginTop: '0.5rem' }}>
          <div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 4px', color: '#0f172a' }}>
              Root Cause & Empirical Delay Investigation
            </h3>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
              Statistical handoff analysis, rework detection, and non-causal delay hypotheses based on recorded timeline evidence.
            </p>
          </div>

          {/* Investigation Summary Badges */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>DELAY THRESHOLD</span>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
                {analytics.rootCause.delayThresholdMin !== null ? `${analytics.rootCause.delayThresholdMin} min` : 'N/A'}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>P75 benchmark cutoff</span>
            </div>

            <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>DELAYED CASES</span>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#dc2626' }}>
                {analytics.rootCause.delayedCasesCount}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Cases exceeding threshold</span>
            </div>

            <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>BASELINE COHORT</span>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#16a34a' }}>
                {analytics.rootCause.baselineCasesCount}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Normal elapsed cases</span>
            </div>

            <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>HYPOTHESES GENERATED</span>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0284c7' }}>
                {analytics.rootCause.hypotheses.length}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Empirical findings</span>
            </div>
          </div>

          {/* Department Handoff Impact */}
          {analytics.rootCause.handoffReport && analytics.rootCause.handoffReport.handoffsByPair.length > 0 && (
            <div style={{ background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{ padding: '0.75rem 1rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                  Department Cross-Handoff Wait Times & Rework
                </h4>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f1f5f9' }}>
                      <th style={{ padding: '6px 12px' }}>From Department</th>
                      <th style={{ padding: '6px 12px' }}>To Department</th>
                      <th style={{ padding: '6px 12px' }}>Transitions</th>
                      <th style={{ padding: '6px 12px' }}>Cases</th>
                      <th style={{ padding: '6px 12px' }}>Avg Wait</th>
                      <th style={{ padding: '6px 12px' }}>Median Wait</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.rootCause.handoffReport.handoffsByPair.slice(0, 10).map((h, idx) => (
                      <tr key={`h-${idx}`} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 12px', fontWeight: 600 }}>{h.fromDepartment}</td>
                        <td style={{ padding: '6px 12px', fontWeight: 600 }}>{h.toDepartment}</td>
                        <td style={{ padding: '6px 12px' }}>{h.transitionCount}</td>
                        <td style={{ padding: '6px 12px' }}>{h.caseCount}</td>
                        <td style={{ padding: '6px 12px' }}>{h.averageWaitMin !== null ? `${h.averageWaitMin} min` : 'N/A'}</td>
                        <td style={{ padding: '6px 12px' }}>{h.medianWaitMin !== null ? `${h.medianWaitMin} min` : 'N/A'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Root Cause Hypotheses Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {analytics.rootCause.hypotheses.map((hyp) => (
              <div
                key={hyp.id}
                style={{
                  background: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  padding: '1rem 1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        background:
                          hyp.category === 'department_handoff'
                            ? '#e0e7ff'
                            : hyp.category === 'rework_loop'
                              ? '#fee2e2'
                              : hyp.category === 'route_deviation'
                                ? '#fef3c7'
                                : '#e0f2fe',
                        color:
                          hyp.category === 'department_handoff'
                            ? '#3730a3'
                            : hyp.category === 'rework_loop'
                              ? '#991b1b'
                              : hyp.category === 'route_deviation'
                                ? '#92400e'
                                : '#075985',
                      }}
                    >
                      {hyp.category}
                    </span>
                    <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                      {hyp.title}
                    </h4>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Affected Cases: {hyp.sourceCaseIds.length}
                  </span>
                </div>

                {/* Observation vs Hypothesis distinction */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.75rem' }}>
                  <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: 6, border: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', display: 'block', marginBottom: '2px' }}>
                      Observable Finding (Fact)
                    </span>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: '#334155' }}>{hyp.observedFinding}</p>
                  </div>

                  <div style={{ background: '#eff6ff', padding: '0.75rem', borderRadius: 6, border: '1px solid #dbeafe' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', display: 'block', marginBottom: '2px' }}>
                      Working Hypothesis (Non-Causal)
                    </span>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: '#1e3a8a' }}>{hyp.hypothesis}</p>
                  </div>
                </div>

                {/* Statistical Details & Recommendations */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.8rem', color: '#475569' }}>
                  <div>
                    <strong>Human Investigation Recommendation:</strong> {hyp.recommendedHumanInvestigation}
                  </div>
                  <div>
                    <strong>Methodology Limitations:</strong> {hyp.limitation}
                  </div>
                  {hyp.supportingStatistics && (
                    <div style={{ color: '#64748b', fontSize: '0.75rem' }}>
                      Metric: {hyp.supportingStatistics.metricName} | p-value: {hyp.supportingStatistics.pValue !== null ? hyp.supportingStatistics.pValue : 'N/A'} | Effect Size: {hyp.supportingStatistics.effectSize !== null ? hyp.supportingStatistics.effectSize : 'N/A'}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
