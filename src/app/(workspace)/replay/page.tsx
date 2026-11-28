'use client';

import React from 'react';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';
import { ReplayDashboard } from '@/components/intelligence/replay';

export default function ReplayPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';
  const activeDataset = workspace?.activeDataset ?? null;

  if (workspaceStatus === 'unavailable') {
    return (
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem' }}>
        <div
          role="alert"
          style={{
            padding: '1.5rem',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#dc2626',
          }}
        >
          <strong>Unavailable:</strong> Dataset service is unavailable.
        </div>
      </div>
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return (
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem' }}>
        <div
          style={{
            padding: '2.5rem',
            textAlign: 'center',
            background: '#f8fafc',
            borderRadius: 8,
            color: '#64748b',
          }}
        >
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>
            Historical Digital Twin Replay
          </h2>
          <p style={{ margin: 0 }}>
            Upload and select a dataset to inspect as-of process states and historical lifecycle replays.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem' }}>
      <ReplayDashboard
        key={activeDatasetId}
        datasetId={activeDatasetId}
        datasetLabel={activeDataset?.name ?? activeDatasetId}
      />
    </div>
  );
}
