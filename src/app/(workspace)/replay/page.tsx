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
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem' }}>
        <div style={{ padding: '1.5rem', color: '#dc2626', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca' }}>
          <strong>Notice:</strong> Workspace dataset services are currently unavailable.
        </div>
      </div>
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem' }}>
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
            No Active Dataset Selected
          </h2>
          <p style={{ margin: 0, fontSize: '0.95rem' }}>
            Select or import a dataset from the sidebar navigation to replay its historical process execution.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem' }}>
      <ReplayDashboard
        datasetId={activeDatasetId}
        datasetLabel={activeDataset?.name ?? `Dataset: ${activeDatasetId}`}
      />
    </div>
  );
}
