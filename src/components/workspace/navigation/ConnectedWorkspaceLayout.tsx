'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { WorkspaceDatasetProvider } from './DatasetContext';
import { WorkspaceShell } from './WorkspaceShell';
import {
  resolveNextActiveDatasetId,
  type WorkspaceDatasetConfig,
  type WorkspaceDatasetOption,
} from './datasetState';

export function notifyDatasetImported(datasetId: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('processlens:dataset-imported', { detail: { datasetId } }),
    );
  }
}

export function ConnectedWorkspaceLayout({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<WorkspaceDatasetConfig>({
    status: 'loading',
    options: [],
  });

  useEffect(() => {
    let isMounted = true;

    async function fetchDatasets(preferredDatasetId?: string | null) {
      try {
        const res = await fetch('/api/v1/datasets');
        if (!res.ok) {
          if (isMounted) {
            setConfig({
              status: 'unavailable',
              options: [],
              statusMessage: 'Dataset service is unavailable.',
            });
          }
          return;
        }
        const json = await res.json();
        const items: Array<{ datasetId: string; name: string; scenario: string }> =
          json.data ?? [];
        const options: WorkspaceDatasetOption[] = items.map((item) => ({
          datasetId: item.datasetId,
          name: item.name || item.datasetId,
          scenario: item.scenario,
        }));

        if (!isMounted) return;

        if (options.length === 0) {
          setConfig({
            status: 'empty',
            options: [],
          });
        } else {
          const nextId = resolveNextActiveDatasetId(options, preferredDatasetId);
          setConfig({
            status: 'ready',
            options,
            initialDatasetId: nextId,
          });
        }
      } catch {
        if (isMounted) {
          setConfig({
            status: 'unavailable',
            options: [],
            statusMessage: 'Dataset service is unavailable.',
          });
        }
      }
    }

    void fetchDatasets();

    const handleImported = (event: Event) => {
      const customEvent = event as CustomEvent<{ datasetId?: string }>;
      void fetchDatasets(customEvent.detail?.datasetId);
    };

    window.addEventListener('processlens:dataset-imported', handleImported);
    return () => {
      isMounted = false;
      window.removeEventListener('processlens:dataset-imported', handleImported);
    };
  }, []);

  return (
    <WorkspaceDatasetProvider config={config}>
      <WorkspaceShell>{children}</WorkspaceShell>
    </WorkspaceDatasetProvider>
  );
}
