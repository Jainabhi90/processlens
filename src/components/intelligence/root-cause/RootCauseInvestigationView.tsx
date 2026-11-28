'use client';

import React, { useState } from 'react';
import type {
  FindingCategory,
  EvidenceStatus,
  RootCauseHypothesis,
  RootCauseInvestigationSummary,
} from '@/intelligence/root-cause';

interface RootCauseInvestigationViewProps {
  summary: RootCauseInvestigationSummary;
  datasetLabel?: string;
}

const CATEGORY_LABELS: Record<FindingCategory, string> = {
  cohort_delay: 'Cohort Delay',
  department_handoff: 'Department Handoff',
  rework_loop: 'Rework Loop',
  route_deviation: 'Route Deviation',
};

const STATUS_CONFIG: Record<
  EvidenceStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  sufficient_evidence: {
    label: 'Sufficient Evidence',
    bg: '#ecfdf5',
    color: '#065f46',
    border: '#a7f3d0',
  },
  insufficient_sample: {
    label: 'Limited Sample',
    bg: '#fffbeb',
    color: '#92400e',
    border: '#fde68a',
  },
  no_significant_difference: {
    label: 'No Significant Difference',
    bg: '#f1f5f9',
    color: '#475569',
    border: '#cbd5e1',
  },
};

function formatMinutes(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unknown';
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(val)} min`;
}

function formatPValue(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return 'N/A';
  if (p < 0.001) return '< 0.001';
  return p.toFixed(3);
}

export function RootCauseInvestigationView({
  summary,
  datasetLabel,
}: RootCauseInvestigationViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<FindingCategory | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<EvidenceStatus | 'all'>('all');
  const [expandedHypotheses, setExpandedHypotheses] = useState<Record<string, boolean>>({});

  const {
    totalCasesAnalyzed,
    delayedCasesCount,
    baselineCasesCount,
    delayThresholdMin,
    hypotheses,
    handoffReport,
    cohortComparisons,
  } = summary;

  const toggleHypothesis = (id: string) => {
    setExpandedHypotheses((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredHypotheses = hypotheses.filter((h) => {
    if (selectedCategory !== 'all' && h.category !== selectedCategory) return false;
    if (selectedStatus !== 'all' && h.status !== selectedStatus) return false;
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Banner / Summary metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Cases Analyzed
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.25rem' }}>
            {totalCasesAnalyzed}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            {datasetLabel ? `Dataset: ${datasetLabel}` : 'Cohort cases'}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Delayed Cohort
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#b91c1c', marginTop: '0.25rem' }}>
            {delayedCasesCount}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            Threshold: {formatMinutes(delayThresholdMin)} (p75+)
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Baseline Cohort
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#047857', marginTop: '0.25rem' }}>
            {baselineCasesCount}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            Cases within normal distribution
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Findings Identified
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#1e293b', marginTop: '0.25rem' }}>
            {hypotheses.length}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            {hypotheses.filter((h) => h.status === 'sufficient_evidence').length} with strong evidence
          </div>
        </div>
      </div>

      {/* Mandatory Non-Causal Guidance Alert */}
      <div
        role="region"
        aria-label="Observational limitation statement"
        style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderLeft: '4px solid #3b82f6',
          borderRadius: 6,
          padding: '1rem',
          fontSize: '0.9rem',
          color: '#334155',
          lineHeight: 1.5,
        }}
      >
        <strong>Observational Root-Cause Principles:</strong> All findings presented are empirical statistical associations derived from historical event logs and SOP models. Statistical correlation does not establish individual fault or operational causality. Human investigation and context verification are required before implementing process changes.
      </div>

      {/* Section Header & Filters */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Root Cause Hypotheses ({filteredHypotheses.length})
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Evidence-backed hypotheses ranked by statistical confidence and sample size.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {/* Category Filter */}
            <select
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as FindingCategory | 'all')}
              style={{
                padding: '6px 12px',
                fontSize: '0.85rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#1e293b',
              }}
            >
              <option value="all">All Categories</option>
              <option value="cohort_delay">Cohort Delay</option>
              <option value="department_handoff">Department Handoff</option>
              <option value="rework_loop">Rework Loop</option>
              <option value="route_deviation">Route Deviation</option>
            </select>

            {/* Status Filter */}
            <select
              aria-label="Filter by evidence status"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as EvidenceStatus | 'all')}
              style={{
                padding: '6px 12px',
                fontSize: '0.85rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#1e293b',
              }}
            >
              <option value="all">All Evidence Levels</option>
              <option value="sufficient_evidence">Sufficient Evidence</option>
              <option value="insufficient_sample">Limited Sample</option>
              <option value="no_significant_difference">No Significant Difference</option>
            </select>
          </div>
        </div>

        {/* Hypotheses List */}
        {filteredHypotheses.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 6 }}>
            No hypotheses match the selected filters.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {filteredHypotheses.map((h: RootCauseHypothesis) => {
              const statusCfg = STATUS_CONFIG[h.status];
              const isExpanded = !!expandedHypotheses[h.id];
              const stats = h.supportingStatistics;

              return (
                <div
                  key={h.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                    padding: '1.25rem',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                  }}
                >
                  {/* Card Title & Badges */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: '#f1f5f9',
                          color: '#334155',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        {CATEGORY_LABELS[h.category] ?? h.category}
                      </span>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: statusCfg.bg,
                          color: statusCfg.color,
                          border: `1px solid ${statusCfg.border}`,
                        }}
                      >
                        {statusCfg.label}
                      </span>
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                        {h.title}
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleHypothesis(h.id)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        fontWeight: 500,
                      }}
                    >
                      {isExpanded ? 'Hide Evidence' : 'View Evidence'}
                    </button>
                  </div>

                  {/* Observed Finding */}
                  <div style={{ fontSize: '0.9rem', color: '#1e293b', lineHeight: 1.5 }}>
                    <strong>Finding:</strong> {h.observedFinding}
                  </div>

                  {/* Supporting Stats Grid */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                      gap: '0.5rem',
                      background: '#f8fafc',
                      padding: '0.75rem',
                      borderRadius: 6,
                      fontSize: '0.85rem',
                    }}
                  >
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Delayed Mean</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatMinutes(stats.delayedCohortMean)}</div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Baseline Mean</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatMinutes(stats.baselineCohortMean)}</div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Delta (Ratio)</div>
                      <div style={{ fontWeight: 600, color: '#b91c1c' }}>
                        {stats.differenceMean !== null ? `+${formatMinutes(stats.differenceMean)}` : 'N/A'}{' '}
                        {stats.ratioMean !== null ? `(${stats.ratioMean.toFixed(1)}x)` : ''}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Sample Size (n)</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>
                        {stats.delayedSampleSize} delayed / {stats.baselineSampleSize} baseline
                      </div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>p-Value</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatPValue(stats.pValue)}</div>
                    </div>
                  </div>

                  {/* Hypothesis Narrative */}
                  <div style={{ fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                    <span style={{ fontWeight: 600, color: '#0f172a' }}>Hypothesis: </span>
                    {h.hypothesis}
                  </div>

                  {/* Recommended Action */}
                  <div style={{ fontSize: '0.85rem', color: '#166534', background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '0.5rem 0.75rem', borderRadius: 4 }}>
                    <strong>Recommended Action:</strong> {h.recommendedHumanInvestigation}
                  </div>

                  {/* Expanded Evidence Details */}
                  {isExpanded && (
                    <div style={{ marginTop: '0.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.8rem', color: '#991b1b', background: '#fef2f2', padding: '6px 10px', borderRadius: 4 }}>
                        <strong>Limitation:</strong> {h.limitation}
                      </div>

                      {h.activityNames.length > 0 && (
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          <strong>Associated Activities:</strong> {h.activityNames.join(', ')}
                        </div>
                      )}

                      {h.sourceCaseIds.length > 0 && (
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          <strong>Source Cases ({h.sourceCaseIds.length}):</strong>{' '}
                          <span style={{ fontFamily: 'monospace' }}>
                            {h.sourceCaseIds.slice(0, 15).join(', ')}
                            {h.sourceCaseIds.length > 15 ? ` ...+${h.sourceCaseIds.length - 15} more` : ''}
                          </span>
                        </div>
                      )}

                      {h.evidenceIds.length > 0 && (
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          <strong>Evidence Record IDs ({h.evidenceIds.length}):</strong>{' '}
                          <span style={{ fontFamily: 'monospace' }}>
                            {h.evidenceIds.slice(0, 10).join(', ')}
                            {h.evidenceIds.length > 10 ? ` ...+${h.evidenceIds.length - 10} more` : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Department Handoff Section */}
      {handoffReport && handoffReport.handoffsByPair.length > 0 && (
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#0f172a' }}>
            Inter-Department Handoff Analysis
          </h3>
          <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#64748b' }}>
            Quantifying friction, queue delays, and rework across organizational boundaries.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Total Cross-Dept Handoffs</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>{handoffReport.totalHandoffs}</div>
            </div>
            <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Mean Wait w/ Handoffs</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b91c1c' }}>
                {formatMinutes(handoffReport.meanWaitWithHandoffs)}
              </div>
            </div>
            <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Mean Wait w/o Handoffs</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#047857' }}>
                {formatMinutes(handoffReport.meanWaitWithoutHandoffs)}
              </div>
            </div>
            <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Rework Rate w/ Handoffs</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                {handoffReport.reworkRateWithHandoffs.toFixed(1)}%
              </div>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '8px' }}>From Department</th>
                  <th style={{ padding: '8px' }}>To Department</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Transitions</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Cases</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Avg Wait</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Median Wait</th>
                </tr>
              </thead>
              <tbody>
                {handoffReport.handoffsByPair.map((pair, idx) => (
                  <tr key={`${pair.fromDepartment}-${pair.toDepartment}-${idx}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px', fontWeight: 600 }}>{pair.fromDepartment}</td>
                    <td style={{ padding: '8px', fontWeight: 600 }}>{pair.toDepartment}</td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>{pair.transitionCount}</td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>{pair.caseCount}</td>
                    <td style={{ padding: '8px', textAlign: 'right', color: '#b91c1c' }}>{formatMinutes(pair.averageWaitMin)}</td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>{formatMinutes(pair.medianWaitMin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cohort Comparison Groupings */}
      {cohortComparisons && cohortComparisons.length > 0 && (
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#0f172a' }}>
            Cohort Delay Distribution
          </h3>
          <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#64748b' }}>
            Distribution of delayed cases across case attributes (priority, complexity, department, site, channel).
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '8px' }}>Dimension</th>
                  <th style={{ padding: '8px' }}>Cohort Group</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Total Cases</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Delayed Cases</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Mean Elapsed</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Median Elapsed</th>
                </tr>
              </thead>
              <tbody>
                {cohortComparisons.map((c, idx) => (
                  <tr key={`${c.dimension}-${c.groupKey}-${idx}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px', textTransform: 'capitalize', color: '#64748b' }}>{c.dimension}</td>
                    <td style={{ padding: '8px', fontWeight: 600 }}>{c.groupKey}</td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>{c.totalCases}</td>
                    <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, color: c.delayedCasesCount > 0 ? '#b91c1c' : '#0f172a' }}>
                      {c.delayedCasesCount}
                    </td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>{formatMinutes(c.meanElapsedMin)}</td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>{formatMinutes(c.medianElapsedMin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
