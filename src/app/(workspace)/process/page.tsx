'use client';

import React, { useEffect, useState } from 'react';
import type { DiscoverySummary } from '@/intelligence/discovery';
import { ProcessGraphViewer } from '@/components/intelligence/graph';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

export default function ProcessPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    discovery: DiscoverySummary | null;
    error: string | null;
  }>({
    datasetId: null,
    discovery: null,
    error: null,
  });

  const [selectedCohortCases, setSelectedCohortCases] = useState<string[]>([]);

  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;

    fetch(`/api/v1/datasets/${activeDatasetId}/process`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('Process discovery is unavailable for the selected dataset.');
        }
        return response.json() as Promise<{ data?: DiscoverySummary; meta?: { datasetId: string } }>;
      })
      .then((body) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        if (!body.data) {
          setLoadedState({
            datasetId: currentDatasetId,
            discovery: null,
            error: 'No process discovery data is available.',
          });
        } else {
          setLoadedState({
            datasetId: currentDatasetId,
            discovery: body.data,
            error: null,
          });
        }
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          discovery: null,
          error: reason instanceof Error ? reason.message : 'Failed to load process discovery.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus]);

  // Derived state based on current workspace selection
  const isMatchingDataset = loadedState.datasetId === activeDatasetId;
  const discovery = isMatchingDataset ? loadedState.discovery : null;

  let error: string | null = null;
  let loading = false;

  if (workspaceStatus === 'unavailable') {
    error = 'Dataset service is unavailable.';
  } else if (workspaceStatus === 'empty' || !activeDatasetId) {
    error = 'Upload and select a dataset to view process discovery.';
  } else if (!isMatchingDataset) {
    loading = true;
  } else {
    error = loadedState.error;
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>Process Discovery</h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>Discover empirical process variants and directly-follows transition graphs from the selected dataset.</p>
      </div>
      {loading && <div role="status" style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>Loading process discovery...</div>}
      {!loading && error && <div role="alert" style={{ padding: '1.5rem', color: '#92400e', background: '#fffbeb', borderRadius: 8, border: '1px solid #fcd34d' }}>{error}</div>}
      {!loading && !error && discovery && <ProcessGraphViewer graph={discovery.graph} variants={discovery.variants} sopSteps={discovery.sopSteps} onSelectCohort={setSelectedCohortCases} />}
      {!loading && !error && selectedCohortCases.length > 0 && <p>{selectedCohortCases.length} cases selected.</p>}
    </div>
  );
}
