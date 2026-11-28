'use client';

import React from 'react';
import type { DepartmentHandoffReport } from '@/intelligence/root-cause/types';

interface HandoffTableProps {
  report: DepartmentHandoffReport;
}

export function HandoffTable({ report }: HandoffTableProps) {
  if (!report || report.handoffsByPair.length === 0) {
    return (
      <div style={{ padding: '1.5rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: '#64748b' }}>
        No inter-department handoffs observed in this dataset.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Summary KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Total Handoffs</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
            {report.totalHandoffs}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Across {report.casesWithHandoffsCount} cases</span>
        </div>

        <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Avg Wait with Handoffs</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0284c7', marginTop: '2px' }}>
            {report.meanWaitWithHandoffs !== null ? `${report.meanWaitWithHandoffs} min` : 'N/A'}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            vs {report.meanWaitWithoutHandoffs !== null ? `${report.meanWaitWithoutHandoffs} min` : 'N/A'} without
          </span>
        </div>

        <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Rework Rate</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#b91c1c', marginTop: '2px' }}>
            {report.reworkRateWithHandoffs}%
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            vs {report.reworkRateWithoutHandoffs}% without handoffs
          </span>
        </div>

        <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Route Deviations</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#d97706', marginTop: '2px' }}>
            {report.deviationRateWithHandoffs}%
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            vs {report.deviationRateWithoutHandoffs}% without handoffs
          </span>
        </div>
      </div>

      {/* Cross-Department Transition Matrix Table */}
      <div style={{ background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '0.75rem 1rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
          Department Handoff Pair Breakdown
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f1f5f9', color: '#475569' }}>
                <th style={{ padding: '8px 12px' }}>From Department</th>
                <th style={{ padding: '8px 12px' }}>To Department</th>
                <th style={{ padding: '8px 12px' }}>Transitions</th>
                <th style={{ padding: '8px 12px' }}>Distinct Cases</th>
                <th style={{ padding: '8px 12px' }}>Mean Wait (min)</th>
                <th style={{ padding: '8px 12px' }}>Median Wait (min)</th>
              </tr>
            </thead>
            <tbody>
              {report.handoffsByPair.map((pair, idx) => (
                <tr key={`${pair.fromDepartment}-${pair.toDepartment}-${idx}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px 12px', fontWeight: 600 }}>{pair.fromDepartment}</td>
                  <td style={{ padding: '8px 12px', fontWeight: 600 }}>{pair.toDepartment}</td>
                  <td style={{ padding: '8px 12px' }}>{pair.transitionCount}</td>
                  <td style={{ padding: '8px 12px' }}>{pair.caseCount}</td>
                  <td style={{ padding: '8px 12px', color: '#0284c7', fontWeight: 600 }}>
                    {pair.averageWaitMin !== null ? `${pair.averageWaitMin} min` : 'N/A'}
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    {pair.medianWaitMin !== null ? `${pair.medianWaitMin} min` : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
