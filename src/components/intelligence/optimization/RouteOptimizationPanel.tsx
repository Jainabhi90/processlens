'use client';

import React from 'react';
import type { RouteComparison, OptimizationAnalysisResult } from '@/intelligence/optimization';

interface RouteOptimizationPanelProps {
  optimization: OptimizationAnalysisResult;
}

export function RouteOptimizationPanel({ optimization }: RouteOptimizationPanelProps) {
  const { routes, comparisons, processOwnerReviewItems, excludedRoutes } = optimization;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Overview Statistics */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Total Distinct Routes</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a' }}>{routes.length}</div>
        </div>
        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Eligible Route Comparisons</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#2563eb' }}>{comparisons.length}</div>
        </div>
        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Review Items (Unfamiliar Routes)</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#d97706' }}>{processOwnerReviewItems.length}</div>
        </div>
        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Excluded Unsafe / Small Routes</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ef4444' }}>{excludedRoutes.length}</div>
        </div>
      </div>

      {/* Observational Route Comparisons */}
      <div style={{ padding: '1.25rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
          Compliance-Aware Route Comparisons
        </h3>
        <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#64748b' }}>
          Controlled comparisons across equivalent priority and complexity cohorts. Minimum cohort threshold: 5 cases.
        </p>

        {comparisons.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 6 }}>
            No authorized alternative routes meet the minimum cohort size (5 cases) and compliance requirements for direct comparison.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {comparisons.map((comp, idx) => (
              <RouteComparisonCard key={`${comp.standardRoute}-${comp.alternativeRoute}-${idx}`} comparison={comp} />
            ))}
          </div>
        )}
      </div>

      {/* Process Owner Review Items (Unfamiliar Recurring Variants) */}
      {processOwnerReviewItems.length > 0 && (
        <div style={{ padding: '1.25rem', background: '#fffbeb', borderRadius: 8, border: '1px solid #fde68a' }}>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 700, color: '#92400e' }}>
            Process Owner Review Required ({processOwnerReviewItems.length} Unfamiliar Recurring Variants)
          </h3>
          <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: '#b45309' }}>
            These variants occur repeatedly but lack formal SOP authorization. They are excluded from optimization recommendations pending management review.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {processOwnerReviewItems.map((item) => (
              <div
                key={item.route}
                style={{
                  padding: '0.75rem',
                  background: '#ffffff',
                  borderRadius: 6,
                  border: '1px solid #fcd34d',
                  fontSize: '0.85rem',
                }}
              >
                <strong>Route: {item.route}</strong> ({item.caseCount} cases)
                <p style={{ margin: '4px 0', color: '#475569' }}>{item.description}</p>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Associated Cases: {item.caseIds.join(', ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Excluded Routes Audit Table */}
      {excludedRoutes.length > 0 && (
        <div style={{ padding: '1.25rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
            Excluded Routes & Safety Criteria Audit
          </h3>
          <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: '#64748b' }}>
            Routes rejected from recommendation due to unauthorized status, missing mandatory controls, small cohorts, or incomplete records.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
                  <th style={{ padding: '8px 12px' }}>Route</th>
                  <th style={{ padding: '8px 12px' }}>Cases</th>
                  <th style={{ padding: '8px 12px' }}>Exclusion Reasons</th>
                </tr>
              </thead>
              <tbody>
                {excludedRoutes.map((er) => (
                  <tr key={er.route} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>{er.route}</td>
                    <td style={{ padding: '8px 12px' }}>{er.caseCount}</td>
                    <td style={{ padding: '8px 12px', color: '#dc2626' }}>
                      <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                        {er.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </td>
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

function RouteComparisonCard({ comparison }: { comparison: RouteComparison }) {
  const { standardRoute, alternativeRoute, cohort, sampleSize, metrics, observationalSummary, caveats, sourceCaseIds } =
    comparison;

  return (
    <div
      style={{
        padding: '1rem',
        borderRadius: 8,
        border: '1px solid #cbd5e1',
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
            Alternative &ldquo;{alternativeRoute}&rdquo; vs Standard &ldquo;{standardRoute}&rdquo;
          </h4>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Cohort: Priority {cohort.priority} | Complexity {cohort.complexity}
          </span>
        </div>
        <div style={{ fontSize: '0.8rem', background: '#e0f2fe', color: '#0369a1', padding: '3px 8px', borderRadius: 4, fontWeight: 500 }}>
          Sample: {sampleSize.standard} std / {sampleSize.alternative} alt
        </div>
      </div>

      <div
        style={{
          padding: '0.75rem',
          borderRadius: 6,
          background: '#eff6ff',
          borderLeft: '4px solid #3b82f6',
          fontSize: '0.875rem',
          color: '#1e40af',
          fontWeight: 500,
        }}
      >
        {observationalSummary}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.5rem', fontSize: '0.825rem' }}>
        <div style={{ padding: '0.5rem', background: '#ffffff', borderRadius: 4, border: '1px solid #e2e8f0' }}>
          <strong>Standard Route Waiting:</strong>
          <div>Median: {metrics.standardWaitMedian !== null ? `${metrics.standardWaitMedian} min` : 'N/A'}</div>
          <div>Mean: {metrics.standardWaitMean !== null ? `${metrics.standardWaitMean} min` : 'N/A'}</div>
        </div>
        <div style={{ padding: '0.5rem', background: '#ffffff', borderRadius: 4, border: '1px solid #e2e8f0' }}>
          <strong>Alternative Route Waiting:</strong>
          <div>Median: {metrics.alternativeWaitMedian !== null ? `${metrics.alternativeWaitMedian} min` : 'N/A'}</div>
          <div>Mean: {metrics.alternativeWaitMean !== null ? `${metrics.alternativeWaitMean} min` : 'N/A'}</div>
        </div>
      </div>

      <div style={{ fontSize: '0.75rem', color: '#64748b', borderTop: '1px solid #e2e8f0', paddingTop: '0.5rem' }}>
        <strong>Compliance & Evidence Caveats:</strong>
        <ul style={{ margin: '4px 0 0 0', paddingLeft: '1.2rem' }}>
          {caveats.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
        <div style={{ marginTop: '4px' }}>
          <strong>Linked Case IDs:</strong> Standard ({sourceCaseIds.standard.join(', ')}), Alternative ({sourceCaseIds.alternative.join(', ')})
        </div>
      </div>
    </div>
  );
}
