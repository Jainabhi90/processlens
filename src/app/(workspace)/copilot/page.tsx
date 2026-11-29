'use client';

import React from 'react';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';
import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import { CopilotChat } from '@/components/copilot';
import pageStyles from '@/components/workspace/IntelligencePage.module.css';

export default function CopilotPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  if (workspaceStatus !== 'ready' || !activeDatasetId) {
    return (
      <DatasetGate
        title="AI Copilot"
        description="Interact with an evidence-backed intelligence assistant to analyze bottlenecks, approval delays, SOP violations, and process simulations."
      >
        {null}
      </DatasetGate>
    );
  }

  return (
    <div className={pageStyles.page}>
      <div style={{ marginBottom: '1rem' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 650, margin: 0, color: '#172338' }}>
          ProcessLens AI Copilot
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>
          Ask natural-language questions about your reconstructed process. Every insight is strictly anchored to verified case IDs, event logs, and SOP rules.
        </p>
      </div>

      <div style={{ width: '100%', maxWidth: '1000px', margin: '0 auto' }}>
        <CopilotChat
          key={activeDatasetId}
          datasetId={activeDatasetId}
          datasetName={workspace?.activeDatasetId ?? 'Selected Dataset'}
        />
      </div>
    </div>
  );
}
