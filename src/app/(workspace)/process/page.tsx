'use client';

import Link from 'next/link';
import { getDatasetScopedCaseHref } from '@/components/workspace/cases';
import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import { PageHeader } from '@/components/workspace/PageHeader';
import pageStyles from '@/components/workspace/IntelligencePage.module.css';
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

  if (workspaceStatus !== 'ready' || !activeDatasetId) {
    return <DatasetGate title="Process discovery" description="See the paths your cases actually take, and where they wait.">{null}</DatasetGate>;
  }

  return (
    <div className={pageStyles.page}>
      <PageHeader title="Process discovery" description="See the paths your cases actually take, and where they wait." />
      {loading && <div role="status" style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>Loading process discovery...</div>}
      {!loading && error && <div role="alert" style={{ padding: '1.5rem', color: '#92400e', background: '#fffbeb', borderRadius: 8, border: '1px solid #fcd34d' }}>{error}</div>}
      {!loading && !error && discovery && <ProcessGraphViewer key={activeDatasetId} graph={discovery.graph} variants={discovery.variants} sopSteps={discovery.sopSteps} onSelectCohort={setSelectedCohortCases} />}
      {!loading && !error && selectedCohortCases.length > 0 && <section className={pageStyles.selection}><h2>{selectedCohortCases.length} cases selected</h2><p>Open a case to inspect its activity timeline and source evidence.</p><div>{selectedCohortCases.slice(0, 10).map(caseId => <Link key={caseId} href={getDatasetScopedCaseHref(caseId, activeDatasetId)}>{caseId}</Link>)}</div>{selectedCohortCases.length > 10 && <p>Showing the first 10 selected cases.</p>}</section>}
    </div>
  );
}
