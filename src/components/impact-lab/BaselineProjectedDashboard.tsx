'use client';

import React from 'react';
import type { SimulationResult } from '@/contracts/handoff';
import type { ImpactScenario } from './types';
import {
  formatMinutes,
  formatPercent,
  formatSignedDelta,
} from './adapters';

interface BaselineProjectedDashboardProps {
  scenario: ImpactScenario;
  result: SimulationResult;
  datasetLabel?: string;
}

export function BaselineProjectedDashboard({
  scenario,
  result,
  datasetLabel,
}: BaselineProjectedDashboardProps) {
  const { baseline, projected, delta } = result;

  const medianDelta = formatSignedDelta(delta.medianElapsedMin);
  const meanDelta = formatSignedDelta(delta.meanElapsedMin);

  // Queue time saved
  const baselineQueue = baseline.totalQueueMin ?? 0;
  const projectedQueue = projected.totalQueueMin ?? 0;
  const queueSaved = Math.max(0, baselineQueue - projectedQueue);
  const queueReductionPct =
    baselineQueue > 0 ? (queueSaved / baselineQueue) * 100 : 0;

  const medianReductionPct =
    baseline.elapsed.median && baseline.elapsed.median > 0 && delta.medianElapsedMin !== null
      ? (-delta.medianElapsedMin / baseline.elapsed.median) * 100
      : 0;

  const meanReductionPct =
    baseline.elapsed.mean && baseline.elapsed.mean > 0 && delta.meanElapsedMin !== null
      ? (-delta.meanElapsedMin / baseline.elapsed.mean) * 100
      : 0;

  const eligibleCount =
    (result as unknown as { eligibleCaseCount?: number }).eligibleCaseCount ??
    result.affectedCaseIds.length;
  const rejectedCount =
    (result as unknown as { rejectedCaseCount?: number }).rejectedCaseCount ??
    result.rejectedCaseIds.length;
  const totalCount = baseline.sampleSize;
  const eligiblePct = totalCount > 0 ? (eligibleCount / totalCount) * 100 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Observational Notice & Estimates Disclaimer */}
      <div
        role="note"
        aria-label="Estimates Disclaimer"
        style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderLeft: '4px solid #2563eb',
          borderRadius: 8,
          padding: '0.875rem 1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <strong style={{ fontSize: '0.85rem', color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.025em' }}>
            Decision-Support Estimate Notice
          </strong>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 650,
              padding: '2px 8px',
              borderRadius: 9999,
              background: '#e0e7ff',
              color: '#3730a3',
            }}
          >
            Mathematical Projection
          </span>
        </div>
        <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569', lineHeight: 1.5 }}>
          Projected performance gains are mathematical sensitivity simulations calculated from recorded historical wait durations.
          They are estimated what-if models and do not represent actual achieved outcomes or operational guarantees.
          Source dataset events and underlying system records remain completely immutable.
        </p>
      </div>

      {/* Primary KPI Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        {/* Median Elapsed */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              padding: '8px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
              Median Elapsed Time
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: medianDelta.color,
                background: medianDelta.isNegative ? '#dcfce7' : '#f1f5f9',
                padding: '2px 6px',
                borderRadius: 4,
              }}
            >
              {medianReductionPct > 0 ? `-${formatPercent(medianReductionPct)}` : medianDelta.text}
            </span>
          </div>
          <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a' }}>
                {formatMinutes(projected.elapsed.median)}
              </span>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                from {formatMinutes(baseline.elapsed.median)}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: 4, background: '#f1f5f9', color: '#475569', fontWeight: 650 }}>
                BASELINE: {formatMinutes(baseline.elapsed.median)}
              </span>
              <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: 4, background: '#dcfce7', color: '#166534', fontWeight: 650 }}>
                PROJECTED: {formatMinutes(projected.elapsed.median)}
              </span>
            </div>
            <div style={{ fontSize: '0.8rem', color: medianDelta.color, fontWeight: 600 }}>
              Delta: {medianDelta.text}
            </div>
          </div>
        </div>

        {/* Mean Elapsed */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              padding: '8px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
              Mean Elapsed Time
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: meanDelta.color,
                background: meanDelta.isNegative ? '#dcfce7' : '#f1f5f9',
                padding: '2px 6px',
                borderRadius: 4,
              }}
            >
              {meanReductionPct > 0 ? `-${formatPercent(meanReductionPct)}` : meanDelta.text}
            </span>
          </div>
          <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a' }}>
                {formatMinutes(projected.elapsed.mean)}
              </span>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                from {formatMinutes(baseline.elapsed.mean)}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: 4, background: '#f1f5f9', color: '#475569', fontWeight: 650 }}>
                BASELINE: {formatMinutes(baseline.elapsed.mean)}
              </span>
              <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: 4, background: '#dcfce7', color: '#166534', fontWeight: 650 }}>
                PROJECTED: {formatMinutes(projected.elapsed.mean)}
              </span>
            </div>
            <div style={{ fontSize: '0.8rem', color: meanDelta.color, fontWeight: 600 }}>
              Delta: {meanDelta.text}
            </div>
          </div>
        </div>

        {/* Total Queue Saved */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              background: '#f0fdf4',
              borderBottom: '1px solid #bbf7d0',
              padding: '8px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>
              Projected Queue Relief
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: '#15803d',
                background: '#dcfce7',
                padding: '2px 6px',
                borderRadius: 4,
              }}
            >
              {formatPercent(queueReductionPct)} saved
            </span>
          </div>
          <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#15803d' }}>
                {formatMinutes(queueSaved)}
              </span>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                gross wait time
              </span>
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Remaining queue: {formatMinutes(projected.totalQueueMin)} (of {formatMinutes(baseline.totalQueueMin)})
            </div>
          </div>
        </div>

        {/* Case Eligibility & Compliance Guard */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              padding: '8px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
              Eligible Cases
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: '#0369a1',
                background: '#e0f2fe',
                padding: '2px 6px',
                borderRadius: 4,
              }}
            >
              {formatPercent(eligiblePct)}
            </span>
          </div>
          <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a' }}>
                {eligibleCount} / {totalCount}
              </span>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                cases
              </span>
            </div>
            <div style={{ fontSize: '0.8rem', color: rejectedCount > 0 ? '#b45309' : '#15803d', fontWeight: 500 }}>
              {rejectedCount > 0
                ? `${rejectedCount} excluded via compliance guard`
                : '100% conforming & complete'}
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Distribution Statistics Table */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ padding: '0.875rem 1.25rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Duration Distribution & Percentile Breakdown
            </h3>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Active scenario: <strong>{scenario.name}</strong> ({scenario.interventions.length} intervention{scenario.interventions.length === 1 ? '' : 's'})
            </span>
          </div>
          {datasetLabel && (
            <span style={{ fontSize: '0.8rem', color: '#475569', background: '#f1f5f9', padding: '3px 8px', borderRadius: 6 }}>
              {datasetLabel}
            </span>
          )}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '10px 14px' }}>Metric / Percentile</th>
                <th style={{ padding: '10px 14px' }}>Baseline (Measured)</th>
                <th style={{ padding: '10px 14px' }}>Projected (Simulated)</th>
                <th style={{ padding: '10px 14px' }}>Signed Delta</th>
                <th style={{ padding: '10px 14px' }}>Percent Change</th>
              </tr>
            </thead>
            <tbody>
              {/* Median Elapsed */}
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#ffffff' }}>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  Median Elapsed Time
                </td>
                <td style={{ padding: '10px 14px' }}>{formatMinutes(baseline.elapsed.median)}</td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  {formatMinutes(projected.elapsed.median)}
                </td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: medianDelta.color }}>
                  {medianDelta.text}
                </td>
                <td style={{ padding: '10px 14px', color: medianDelta.color }}>
                  {medianReductionPct > 0 ? `-${formatPercent(medianReductionPct)}` : '0.0%'}
                </td>
              </tr>

              {/* Mean Elapsed */}
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#ffffff' }}>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  Mean Elapsed Time
                </td>
                <td style={{ padding: '10px 14px' }}>{formatMinutes(baseline.elapsed.mean)}</td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  {formatMinutes(projected.elapsed.mean)}
                </td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: meanDelta.color }}>
                  {meanDelta.text}
                </td>
                <td style={{ padding: '10px 14px', color: meanDelta.color }}>
                  {meanReductionPct > 0 ? `-${formatPercent(meanReductionPct)}` : '0.0%'}
                </td>
              </tr>

              {/* P75 Elapsed */}
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#ffffff' }}>
                <td style={{ padding: '10px 14px', fontWeight: 600, color: '#334155' }}>
                  P75 Duration (Upper Quartile)
                </td>
                <td style={{ padding: '10px 14px' }}>
                  {formatMinutes((baseline.elapsed as unknown as { p75?: number }).p75)}
                </td>
                <td style={{ padding: '10px 14px' }}>
                  {formatMinutes((projected.elapsed as unknown as { p75?: number }).p75)}
                </td>
                <td style={{ padding: '10px 14px', color: '#15803d' }}>
                  {(() => {
                    const b75 = (baseline.elapsed as unknown as { p75?: number }).p75;
                    const p75 = (projected.elapsed as unknown as { p75?: number }).p75;
                    if (b75 && p75) return formatSignedDelta(p75 - b75).text;
                    return 'N/A';
                  })()}
                </td>
                <td style={{ padding: '10px 14px', color: '#64748b' }}>Quartile Shift</td>
              </tr>

              {/* P90 Elapsed */}
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#ffffff' }}>
                <td style={{ padding: '10px 14px', fontWeight: 600, color: '#334155' }}>
                  P90 Duration (Delay Threshold)
                </td>
                <td style={{ padding: '10px 14px' }}>{formatMinutes(baseline.elapsed.p90)}</td>
                <td style={{ padding: '10px 14px' }}>{formatMinutes(projected.elapsed.p90)}</td>
                <td style={{ padding: '10px 14px', color: '#15803d' }}>
                  {baseline.elapsed.p90 && projected.elapsed.p90
                    ? formatSignedDelta(projected.elapsed.p90 - baseline.elapsed.p90).text
                    : 'N/A'}
                </td>
                <td style={{ padding: '10px 14px', color: '#64748b' }}>Tail Compaction</td>
              </tr>

              {/* Total Queue Duration */}
              <tr style={{ background: '#f8fafc' }}>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f172a' }}>
                  Total Queue / Waiting Time
                </td>
                <td style={{ padding: '10px 14px' }}>{formatMinutes(baseline.totalQueueMin)}</td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#15803d' }}>
                  {formatMinutes(projected.totalQueueMin)}
                </td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#15803d' }}>
                  -{formatMinutes(queueSaved)}
                </td>
                <td style={{ padding: '10px 14px', fontWeight: 700, color: '#15803d' }}>
                  -{formatPercent(queueReductionPct)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Assumptions & Operational Boundaries */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
            Simulation Assumptions
          </h4>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8rem', color: '#475569', lineHeight: 1.6 }}>
            {result.assumptions.map((a, i) => (
              <li key={`assump-${i}`}>{a}</li>
            ))}
          </ul>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
            Observational Limitations
          </h4>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8rem', color: '#475569', lineHeight: 1.6 }}>
            {result.limitations.map((l, i) => (
              <li key={`lim-${i}`}>{l}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
