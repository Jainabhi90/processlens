import React from 'react';
import type { SimulationResult as CanonicalSimulationResult } from '@/contracts';

interface SimulationDashboardProps {
  result: CanonicalSimulationResult;
  interventionActivity: string;
  interventionFraction: number;
}

export function SimulationDashboard({
  result,
  interventionActivity,
  interventionFraction,
}: SimulationDashboardProps) {
  const { baseline, projected, delta, affectedCaseIds, rejectedCaseIds, assumptions, limitations } = result;

  const pct = Math.round(interventionFraction * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Summary KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Eligible Cohort Sample</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a' }}>
            {baseline.sampleSize} cases
          </div>
          <span style={{ fontSize: '0.75rem', color: '#16a34a' }}>
            {affectedCaseIds.length} affected by intervention
          </span>
        </div>

        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Projected Median Elapsed</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#2563eb' }}>
            {projected.elapsed.median !== null ? `${projected.elapsed.median} min` : 'N/A'}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Baseline: {baseline.elapsed.median !== null ? `${baseline.elapsed.median} min` : 'N/A'}
            {delta.medianElapsedMin !== null && delta.medianElapsedMin > 0 && ` (-${delta.medianElapsedMin} min)`}
          </span>
        </div>

        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Total Queue Time Saved</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669' }}>
            {delta.queueMin !== null ? `${delta.queueMin} min` : '0 min'}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Across {affectedCaseIds.length} eligible instances
          </span>
        </div>

        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Excluded Unsafe / Deviated Cases</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#dc2626' }}>
            {rejectedCaseIds.length} cases
          </div>
          <span style={{ fontSize: '0.75rem', color: '#dc2626' }}>
            Protected by compliance guardrails
          </span>
        </div>
      </div>

      {/* Comparison Detail Panel */}
      <div style={{ padding: '1.25rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
          Baseline vs. Projected Duration Distribution
        </h3>
        <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#64748b' }}>
          Simulating a {pct}% queue reduction on &ldquo;{interventionActivity}&rdquo; without removing mandatory controls.
        </p>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
                <th style={{ padding: '8px 12px' }}>Metric</th>
                <th style={{ padding: '8px 12px' }}>Baseline Observed</th>
                <th style={{ padding: '8px 12px' }}>Projected Scenario</th>
                <th style={{ padding: '8px 12px' }}>Delta (Reduction)</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '8px 12px', fontWeight: 600 }}>Median Elapsed Duration</td>
                <td style={{ padding: '8px 12px' }}>{baseline.elapsed.median !== null ? `${baseline.elapsed.median} min` : 'N/A'}</td>
                <td style={{ padding: '8px 12px', color: '#2563eb', fontWeight: 600 }}>
                  {projected.elapsed.median !== null ? `${projected.elapsed.median} min` : 'N/A'}
                </td>
                <td style={{ padding: '8px 12px', color: '#059669', fontWeight: 600 }}>
                  {delta.medianElapsedMin !== null && delta.medianElapsedMin > 0 ? `-${delta.medianElapsedMin} min` : '0 min'}
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '8px 12px', fontWeight: 600 }}>Mean Elapsed Duration</td>
                <td style={{ padding: '8px 12px' }}>{baseline.elapsed.mean !== null ? `${baseline.elapsed.mean} min` : 'N/A'}</td>
                <td style={{ padding: '8px 12px', color: '#2563eb', fontWeight: 600 }}>
                  {projected.elapsed.mean !== null ? `${projected.elapsed.mean} min` : 'N/A'}
                </td>
                <td style={{ padding: '8px 12px', color: '#059669', fontWeight: 600 }}>
                  {delta.meanElapsedMin !== null && delta.meanElapsedMin > 0 ? `-${delta.meanElapsedMin} min` : '0 min'}
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '8px 12px', fontWeight: 600 }}>90th Percentile (P90) Elapsed</td>
                <td style={{ padding: '8px 12px' }}>{baseline.elapsed.p90 !== null ? `${baseline.elapsed.p90} min` : 'N/A'}</td>
                <td style={{ padding: '8px 12px' }}>{projected.elapsed.p90 !== null ? `${projected.elapsed.p90} min` : 'N/A'}</td>
                <td style={{ padding: '8px 12px' }}>
                  {baseline.elapsed.p90 !== null && projected.elapsed.p90 !== null
                    ? `-${Math.round((baseline.elapsed.p90 - projected.elapsed.p90) * 10) / 10} min`
                    : 'N/A'}
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '8px 12px', fontWeight: 600 }}>Cumulative Queue Time</td>
                <td style={{ padding: '8px 12px' }}>{baseline.totalQueueMin !== null ? `${baseline.totalQueueMin} min` : 'N/A'}</td>
                <td style={{ padding: '8px 12px' }}>{projected.totalQueueMin !== null ? `${projected.totalQueueMin} min` : 'N/A'}</td>
                <td style={{ padding: '8px 12px', color: '#059669', fontWeight: 600 }}>
                  {delta.queueMin !== null ? `-${delta.queueMin} min` : '0 min'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Assumptions and Limitations Alert Callouts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
        <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.95rem', fontWeight: 700, color: '#1e293b' }}>
            Guardrail Assumptions
          </h4>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.825rem', color: '#475569' }}>
            {assumptions.map((item, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div style={{ padding: '1rem', background: '#fffbeb', borderRadius: 8, border: '1px solid #fde68a' }}>
          <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.95rem', fontWeight: 700, color: '#92400e' }}>
            Methodological Limitations
          </h4>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.825rem', color: '#92400e' }}>
            {limitations.map((item, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Case-Level Audit Reference */}
      <div style={{ padding: '1rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: '0.8rem' }}>
        <strong>Audit Trail:</strong>
        <div style={{ marginTop: 4, color: '#64748b' }}>
          <strong>Affected Case IDs ({affectedCaseIds.length}):</strong>{' '}
          {affectedCaseIds.length > 0 ? affectedCaseIds.join(', ') : 'None'}
        </div>
        {rejectedCaseIds.length > 0 && (
          <div style={{ marginTop: 4, color: '#dc2626' }}>
            <strong>Rejected / Ineligible Case IDs ({rejectedCaseIds.length}):</strong>{' '}
            {rejectedCaseIds.join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}
