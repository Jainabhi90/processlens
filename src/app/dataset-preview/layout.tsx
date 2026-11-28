import type { ReactNode } from 'react';
import {
  WorkspaceShell,
  type WorkspaceDatasetConfig,
} from '@/components/workspace/navigation';

const PREVIEW_DATASET_CONFIG: WorkspaceDatasetConfig = {
  status: 'ready',
  initialDatasetId: 'synthetic-demo',
  options: [
    {
      datasetId: 'synthetic-demo',
      name: 'Synthetic Procurement Demo',
      scenario: 'procurement',
    },
    {
      datasetId: 'synthetic-benchmark',
      name: 'Synthetic Baseline Run',
      scenario: 'procurement',
    },
  ],
};

export default function DatasetPreviewLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <WorkspaceShell datasetConfig={PREVIEW_DATASET_CONFIG}>
      {children}
    </WorkspaceShell>
  );
}
