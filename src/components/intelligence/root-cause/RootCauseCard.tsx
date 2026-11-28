'use client';

import React, { useState } from 'react';
import type { RootCauseHypothesis } from '@/intelligence/root-cause/types';

interface RootCauseCardProps {
  hypothesis: RootCauseHypothesis;
}

export function RootCauseCard({ hypothesis }: RootCauseCardProps) {
  const [showCases, setShowCases] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);

  const stats = hypothesis.supportingStatistics;

  const categoryLabels: Record<string, { label: string; bg: string; color: string }> = {
    cohort_delay: { label: 'Cohort Delay', bg: '#eff6ff', color: '#1e40af' },
    department_handoff: { label: 'Department Handoff', bg: '#f5f3ff', color: '#5b21b6' },
    rework_loop: { label: 'Rework Loop', bg: '#fff1f2', color: '#9f1239' },
    route_deviation: { label: 'Route Deviation', bg: '#fffbeb', color: '#92400e' },
  };

  const statusLabels: Record<string, { label: string; bg: string; color: string }> = {
    sufficient_evidence: { label: 'Sufficient Evidence', bg: '#ecfdf5', color: '#065f46' },
    insufficient_sample: { label: 'Insufficient Evidence (Small Cohort)', bg: '#fef3c7', color: '#92400e' },
    no_significant_difference: { label: 'No Significant Difference', bg: '#f1f5f9', color: '#475569' },
  };

  const catStyle = categoryLabels[hypothesis.category] ?? { label: hypothesis.category, bg: '#f1f5f9', color: '#334155' };
  const statStyle = statusLabels[hypothesis.status] ?? { label: hypothesis.status, bg: '#f1f5f9', color: '#334155' };

  return (
    <div
      data-testid={`root-cause-card-${hypothesis.id}`}
      style={{
        background: '#ffffff',
        borderRadius: 8,
        border: '1px solid #e2e8f0',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
      }}
    >
      {/* Header Badges & Title */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: '0.75rem',
                fontWeight: 700,
                background: catStyle.bg,
                color: catStyle.color,
              }}
            >
              {catStyle.label}
            </span>
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: '0.75rem',
                fontWeight: 600,
                background: statStyle.bg,
                color: statStyle.color,
                border: '1px solid rgba(0,0,0,0.05)',
              }}
            >
              {statStyle.label}
            </span>
          </div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            {hypothesis.title}
          </h3>
        </div>

        <div style={{ fontSize: '0.8rem', color: '#64748b', textAlign: 'right' }}>
          <div>Sample: <strong>{stats.delayedSampleSize}</strong> delayed / <strong>{stats.baselineSampleSize}</strong> baseline</div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Min required: {stats.minSampleSizeRequired}</div>
        </div>
      </div>

      {/* Observed Finding (Fact) vs Working Hypothesis (Non-Causal) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: 6, border: '1px solid #f1f5f9' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '4px' }}>
            1. Observed Finding (Empirical Measurement)
          </span>
          <p style={{ margin: 0, fontSize: '0.88rem', color: '#1e293b', lineHeight: 1.45 }}>
            {hypothesis.observedFinding}
          </p>
        </div>

        <div style={{ background: '#eff6ff', padding: '0.85rem', borderRadius: 6, border: '1px solid #dbeafe' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '4px' }}>
            2. Cautious Hypothesis (Correlation ≠ Causality)
          </span>
          <p style={{ margin: 0, fontSize: '0.88rem', color: '#1e3a8a', lineHeight: 1.45 }}>
            {hypothesis.hypothesis}
          </p>
        </div>
      </div>

      {/* Supporting Statistics Grid */}
      <div style={{ background: '#fafafa', padding: '0.75rem 1rem', borderRadius: 6, border: '1px solid #f0f0f0' }}>
        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
          3. Supporting Statistics ({stats.metricName})
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
          <div>
            <span style={{ color: '#64748b', display: 'block' }}>Delayed Mean:</span>
            <strong style={{ color: '#0f172a' }}>{stats.delayedCohortMean !== null ? `${stats.delayedCohortMean} min` : 'N/A'}</strong>
          </div>
          <div>
            <span style={{ color: '#64748b', display: 'block' }}>Baseline Mean:</span>
            <strong style={{ color: '#0f172a' }}>{stats.baselineCohortMean !== null ? `${stats.baselineCohortMean} min` : 'N/A'}</strong>
          </div>
          <div>
            <span style={{ color: '#64748b', display: 'block' }}>Difference:</span>
            <strong style={{ color: stats.differenceMean && stats.differenceMean > 0 ? '#b91c1c' : '#0f172a' }}>
              {stats.differenceMean !== null ? `${stats.differenceMean > 0 ? '+' : ''}${stats.differenceMean} min` : 'N/A'}
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748b', display: 'block' }}>Delayed Median:</span>
            <strong style={{ color: '#0f172a' }}>{stats.delayedCohortMedian !== null ? `${stats.delayedCohortMedian} min` : 'N/A'}</strong>
          </div>
          {stats.pValue !== null && (
            <div>
              <span style={{ color: '#64748b', display: 'block' }}>p-value:</span>
              <strong style={{ color: '#0f172a' }}>{stats.pValue}</strong>
            </div>
          )}
          {stats.effectSize !== null && (
            <div>
              <span style={{ color: '#64748b', display: 'block' }}>Effect Size (d):</span>
              <strong style={{ color: '#0f172a' }}>{stats.effectSize}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Limitations & Recommended Investigation */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.83rem', color: '#334155' }}>
        <div style={{ padding: '0.6rem 0.85rem', background: '#fffbeb', borderRadius: 6, border: '1px solid #fef3c7' }}>
          <strong style={{ color: '#92400e' }}>4. Methodology Limitations: </strong>
          <span style={{ color: '#78350f' }}>{hypothesis.limitation}</span>
        </div>

        <div style={{ padding: '0.6rem 0.85rem', background: '#f0fdf4', borderRadius: 6, border: '1px solid #dcfce7' }}>
          <strong style={{ color: '#166534' }}>5. Recommended Human Investigation: </strong>
          <span style={{ color: '#14532d' }}>{hypothesis.recommendedHumanInvestigation}</span>
        </div>
      </div>

      {/* Evidence & Case Traceability */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid #f1f5f9' }}>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => setShowCases(!showCases)}
            style={{
              fontSize: '0.78rem',
              color: '#2563eb',
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {showCases ? 'Hide' : 'View'} Source Cases ({hypothesis.sourceCaseIds.length})
          </button>
          <span style={{ color: '#cbd5e1' }}>|</span>
          <button
            type="button"
            onClick={() => setShowEvidence(!showEvidence)}
            style={{
              fontSize: '0.78rem',
              color: '#2563eb',
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {showEvidence ? 'Hide' : 'View'} Evidence IDs ({hypothesis.evidenceIds.length})
          </button>
        </div>

        {hypothesis.activityNames.length > 0 && (
          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Activities: {hypothesis.activityNames.join(', ')}
          </div>
        )}
      </div>

      {showCases && (
        <div style={{ padding: '0.6rem 0.85rem', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: '0.78rem' }}>
          <span style={{ fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>Linked Case IDs:</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
            {hypothesis.sourceCaseIds.map((cid) => (
              <span key={cid} style={{ padding: '1px 6px', background: '#e2e8f0', borderRadius: 3, fontFamily: 'monospace' }}>
                {cid}
              </span>
            ))}
          </div>
        </div>
      )}

      {showEvidence && (
        <div style={{ padding: '0.6rem 0.85rem', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: '0.78rem' }}>
          <span style={{ fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>Linked Event Evidence IDs:</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxHeight: 100, overflowY: 'auto' }}>
            {hypothesis.evidenceIds.slice(0, 30).map((eid) => (
              <span key={eid} style={{ padding: '1px 6px', background: '#e2e8f0', borderRadius: 3, fontFamily: 'monospace', fontSize: '0.72rem' }}>
                {eid}
              </span>
            ))}
            {hypothesis.evidenceIds.length > 30 && (
              <span style={{ color: '#64748b' }}>+{hypothesis.evidenceIds.length - 30} more</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
