'use client';

import React from 'react';
import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';
import { ImpactLabWorkspace } from '@/components/impact-lab';

export default function ImpactLabPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  if (workspaceStatus !== 'ready' || !activeDatasetId) {
    return (
      <DatasetGate
        title="Improvement Impact Lab"
        description="Simulate what-if process interventions, model duration compression, and cross-compare scenarios with strict compliance eligibility."
      >
        {null}
      </DatasetGate>
    );
  }

  return (
    <ImpactLabWorkspace
      key={activeDatasetId}
      activeDatasetId={activeDatasetId}
      datasetName={workspace?.activeDataset?.name}
    />
  );
}
