'use client';

import React from 'react';
import type { DurationStats } from '@/intelligence/analytics';

interface StatMetricCardProps {
  title: string;
  stats: DurationStats;
  unit?: string;
  limitationNote?: string;
}

export function StatMetricCard({
  title,
  stats,
  unit = 'min',
  limitationNote,
}: StatMetricCardProps) {
  const formatVal = (v: number | null) => (v !== null ? `${v} ${unit}` : 'N/A');

  return (
    <div
      style={{
        padding: '1rem',
        borderRadius: 8,
        border: '1px solid #e2e8f0',
        background: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
          {title}
        </h4>
        <span style={{ fontSize: '0.75rem', color: '#64748b', background: '#f1f5f9', padding: '2px 6px', borderRadius: 4 }}>
          {stats.count} samples ({stats.excludedCount} excluded)
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', marginTop: '0.25rem' }}>
        <div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Mean:</span>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>{formatVal(stats.mean)}</div>
        </div>
        <div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Median (P50):</span>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>{formatVal(stats.median)}</div>
        </div>
        <div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>P90:</span>
          <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#475569' }}>{formatVal(stats.p90)}</div>
        </div>
        <div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Max / Total:</span>
          <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#475569' }}>
            {formatVal(stats.max)} / {formatVal(stats.total)}
          </div>
        </div>
      </div>

      {limitationNote && (
        <div style={{ fontSize: '0.72rem', color: '#94a3b8', borderTop: '1px solid #f1f5f9', paddingTop: '0.35rem' }}>
          {limitationNote}
        </div>
      )}
    </div>
  );
}
