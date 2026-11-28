'use client';

import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import { PageHeader } from '@/components/workspace/PageHeader';
import pageStyles from '@/components/workspace/IntelligencePage.module.css';
import React from 'react';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';
import { ReplayDashboard } from '@/components/intelligence/replay';

export default function ReplayPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';
  const activeDataset = workspace?.activeDataset ?? null;

  if (workspaceStatus !== 'ready' || !activeDatasetId) {
    return <DatasetGate title="Historical replay" description="Step through recorded events to see your process at a point in time.">{null}</DatasetGate>;
  }

  return (
    <div className={pageStyles.page}>
      <PageHeader title="Historical replay" description="Step through recorded events to see your process at a point in time." />
      <ReplayDashboard
        key={activeDatasetId}
        datasetId={activeDatasetId}
        datasetLabel={activeDataset?.name ?? activeDatasetId}
      />
    </div>
  );
}
