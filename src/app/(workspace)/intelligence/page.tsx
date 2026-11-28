'use client';

import React, { useEffect, useState, useTransition } from 'react';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { OptimizationAnalysisResult } from '@/intelligence/optimization';
import { BottleneckDashboard } from '@/components/intelligence/analytics';
import { RouteOptimizationPanel } from '@/components/intelligence/optimization';
import { RootCauseViewer } from '@/components/intelligence/root-cause';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

export default function IntelligencePage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [activeTab, setActiveTab] = useState<'analytics' | 'root-cause' | 'optimization'>('analytics');
  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    analytics: ProcessAnalyticsSummary | null;
    optimization: OptimizationAnalysisResult | null;
    sourceLabel: string;
    error: string | null;
  }>({
    datasetId: null,
    analytics: null,
    optimization: null,
    sourceLabel: '',
    error: null,
  });

  const [refreshCount, setRefreshCount] = useState(0);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;

    Promise.all([
      fetch(`/api/v1/datasets/${activeDatasetId}/analytics`, { signal: controller.signal }),
      fetch(`/api/v1/datasets/${activeDatasetId}/alternatives`, { signal: controller.signal }),
    ])
      .then(async ([analyticsRes, optRes]) => {
        if (!analyticsRes.ok) {
          throw new Error(`Analytics API returned ${analyticsRes.status}`);
        }
        const analyticsJson = await analyticsRes.json();
        const optJson = optRes.ok ? await optRes.json() : { data: null };

        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }

        setLoadedState({
          datasetId: currentDatasetId,
          analytics: analyticsJson.data ?? null,
          optimization: optJson.data ?? null,
          sourceLabel: `Production API (Dataset: ${currentDatasetId})`,
          error: null,
        });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          analytics: null,
          optimization: null,
          sourceLabel: '',
          error:
            reason instanceof Error
              ? reason.message
              : 'Intelligence insights are unavailable until a persisted dataset can be loaded.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, refreshCount]);

  // Derived state based on current workspace selection
  const isMatchingDataset = loadedState.datasetId === activeDatasetId;
  const analytics = isMatchingDataset ? loadedState.analytics : null;
  const optimization = isMatchingDataset ? loadedState.optimization : null;
  const sourceLabel = isMatchingDataset ? loadedState.sourceLabel : '';

  let error: string | null = null;
  let loading = false;

  if (workspaceStatus === 'unavailable') {
    error = 'Intelligence insights are unavailable until a persisted dataset can be loaded.';
  } else if (workspaceStatus === 'empty' || !activeDatasetId) {
    error = 'Upload and select a dataset to view intelligence insights.';
  } else if (!isMatchingDataset) {
    loading = true;
  } else {
    error = loadedState.error;
  }

  const handleRefresh = () => {
    startTransition(() => {
      setRefreshCount((c) => c + 1);
    });
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Process Intelligence & Optimization
          </h1>
          <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
            Bottleneck diagnostics, performance distributions, and compliance-aware route optimization.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading || isPending}
          style={{
            padding: '6px 14px',
            fontSize: '0.85rem',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            cursor: loading || isPending ? 'not-allowed' : 'pointer',
            fontWeight: 500,
          }}
        >
          {loading || isPending ? 'Refreshing...' : 'Refresh Data'}
        </button>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.5rem' }}>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'analytics' ? '#0f172a' : 'transparent',
            color: activeTab === 'analytics' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Bottlenecks & Timing
        </button>
        <button
          type="button"
          data-testid="tab-root-cause"
          onClick={() => setActiveTab('root-cause')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'root-cause' ? '#0f172a' : 'transparent',
            color: activeTab === 'root-cause' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Root Cause Investigation
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('optimization')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'optimization' ? '#0f172a' : 'transparent',
            color: activeTab === 'optimization' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Route Optimization & Alternatives
        </button>
      </div>

      {loading && (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
          Loading intelligence insights...
        </div>
      )}

      {error && (
        <div style={{ padding: '1.5rem', color: '#dc2626', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca' }}>
          <strong>Notice:</strong> {error}
        </div>
      )}

      {!loading && !error && (
        <>
          {activeTab === 'analytics' && analytics && (
            <BottleneckDashboard analytics={analytics} datasetLabel={sourceLabel} />
          )}
          {activeTab === 'root-cause' && analytics?.rootCause && (
            <RootCauseViewer summary={analytics.rootCause} />
          )}
          {activeTab === 'optimization' && optimization && (
            <RouteOptimizationPanel optimization={optimization} />
          )}
        </>
      )}
    </div>
  );
}
