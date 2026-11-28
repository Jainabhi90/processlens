'use client';

import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import pageStyles from '@/components/workspace/IntelligencePage.module.css';
import React, { useEffect, useState, useTransition, useMemo, useRef } from 'react';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { OptimizationAnalysisResult } from '@/intelligence/optimization';
import type { RiskResponse } from '@/contracts/handoff';
import { BottleneckDashboard } from '@/components/intelligence/analytics';
import { RouteOptimizationPanel } from '@/components/intelligence/optimization';
import { RootCauseViewer } from '@/components/intelligence/root-cause';
import { RiskWarningsPanel } from '@/components/intelligence/prediction';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

type IntelligenceTab = 'analytics' | 'root-cause' | 'optimization' | 'risk';

interface CohortFiltersState {
  status: string;
  priority: string;
  complexity: string;
  site: string;
  channel: string;
  q: string;
}

const INITIAL_FILTERS: CohortFiltersState = {
  status: '',
  priority: '',
  complexity: '',
  site: '',
  channel: '',
  q: '',
};

export default function IntelligencePage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';
  const activeDataset = workspace?.activeDataset ?? null;

  const [activeTab, setActiveTab] = useState<IntelligenceTab>('analytics');
  const [filters, setFilters] = useState<CohortFiltersState>(INITIAL_FILTERS);

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    analytics: ProcessAnalyticsSummary | null;
    optimization: OptimizationAnalysisResult | null;
    riskData: RiskResponse | null;
    riskNotice: string | null;
    sourceLabel: string;
    error: string | null;
  }>({
    datasetId: null,
    analytics: null,
    optimization: null,
    riskData: null,
    riskNotice: null,
    sourceLabel: '',
    error: null,
  });

  const [refreshCount, setRefreshCount] = useState(0);
  const [isPending, startTransition] = useTransition();

  const reqSeqRef = useRef<number>(0);

  // Construct query string for cohort filters
  const filterQueryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.complexity) params.set('complexity', filters.complexity);
    if (filters.site) params.set('site', filters.site);
    if (filters.channel) params.set('channel', filters.channel);
    if (filters.q.trim()) params.set('q', filters.q.trim());
    const str = params.toString();
    return str ? `?${str}` : '';
  }, [filters]);

  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;
    const currentSeq = ++reqSeqRef.current;

    async function loadAll() {
      try {
        const [analyticsRes, optRes, replayRes] = await Promise.all([
          fetch(`/api/v1/datasets/${currentDatasetId}/analytics${filterQueryString}`, {
            signal: controller.signal,
          }),
          fetch(`/api/v1/datasets/${currentDatasetId}/alternatives${filterQueryString}`, {
            signal: controller.signal,
          }),
          fetch(`/api/v1/datasets/${currentDatasetId}/replay`, {
            signal: controller.signal,
          }).catch(() => null),
        ]);

        if (!analyticsRes.ok) {
          throw new Error(`Analytics API returned ${analyticsRes.status}`);
        }
        const analyticsJson = await analyticsRes.json();
        const optJson = optRes.ok ? await optRes.json() : { data: null };

        let asOfMs = Date.now();
        if (replayRes && replayRes.ok) {
          const replayJson = await replayRes.json();
          if (replayJson.data?.maxMs && Number.isFinite(replayJson.data.maxMs)) {
            asOfMs = replayJson.data.maxMs;
          }
        }

        let riskData: RiskResponse | null = null;
        let riskNotice: string | null = null;

        try {
          const riskRes = await fetch(
            `/api/v1/datasets/${currentDatasetId}/risk?asOfMs=${asOfMs}`,
            { signal: controller.signal }
          );
          if (riskRes.ok) {
            const riskJson = await riskRes.json();
            // Parse canonical RiskResponse envelope
            riskData = riskJson.data ?? null;
          } else if (riskRes.status === 501) {
            riskNotice = 'Predictive risk calculations are pending upstream engine integration (HTTP 501).';
          } else {
            riskNotice = `Risk API returned HTTP ${riskRes.status}.`;
          }
        } catch (riskErr: unknown) {
          if (!controller.signal.aborted) {
            riskNotice =
              riskErr instanceof Error ? riskErr.message : 'Failed to query risk calculations.';
          }
        }

        if (controller.signal.aborted || currentSeq !== reqSeqRef.current || currentDatasetId !== activeDatasetId) {
          return;
        }

        setLoadedState({
          datasetId: currentDatasetId,
          analytics: analyticsJson.data ?? null,
          optimization: optJson.data ?? null,
          riskData,
          riskNotice,
          sourceLabel: activeDataset?.name ?? `Production API (Dataset: ${currentDatasetId})`,
          error: null,
        });
      } catch (reason: unknown) {
        if (controller.signal.aborted || currentSeq !== reqSeqRef.current || currentDatasetId !== activeDatasetId) {
          return;
        }
        setLoadedState({
          datasetId: currentDatasetId,
          analytics: null,
          optimization: null,
          riskData: null,
          riskNotice: null,
          sourceLabel: '',
          error:
            reason instanceof Error
              ? reason.message
              : 'Intelligence insights are unavailable until a persisted dataset can be loaded.',
        });
      }
    }

    void loadAll();

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, refreshCount, filterQueryString, activeDataset?.name]);

  const isMatchingDataset = loadedState.datasetId === activeDatasetId;
  const analytics = isMatchingDataset ? loadedState.analytics : null;
  const optimization = isMatchingDataset ? loadedState.optimization : null;
  const riskData = isMatchingDataset ? loadedState.riskData : null;
  const riskNotice = isMatchingDataset ? loadedState.riskNotice : null;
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

  const handleFilterChange = (field: keyof CohortFiltersState, value: string) => {
    startTransition(() => {
      setFilters((prev) => ({ ...prev, [field]: value }));
    });
  };

  const handleClearFilters = () => {
    startTransition(() => {
      setFilters(INITIAL_FILTERS);
    });
  };

  const hasActiveFilters = Boolean(
    filters.status ||
    filters.priority ||
    filters.complexity ||
    filters.site ||
    filters.channel ||
    filters.q.trim()
  );

  if (workspaceStatus !== 'ready' || !activeDatasetId) {
    return <DatasetGate title="Intelligence" description="Find delays, investigate contributing factors, and compare process routes.">{null}</DatasetGate>;
  }

  return (
    <div className={pageStyles.page}>
      {/* Header bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 650, margin: 0, color: '#172338' }}>
            Intelligence
          </h1>
          <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
            Find delays, investigate contributing factors, and compare process routes.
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

      {/* Canonical Cohort Filter Bar */}
      {activeTab !== 'risk' && <div
        role="search"
        aria-label="Cohort filters"
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
            Cohort Filter Parameters
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              style={{
                fontSize: '0.75rem',
                color: '#dc2626',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Clear Filters
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
          <div>
            <label htmlFor="filter-status" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '2px' }}>
              Status
            </label>
            <select
              id="filter-status"
              value={filters.status}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            >
              <option value="">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="In progress">In progress</option>
              <option value="Unknown">Unknown</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-priority" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '2px' }}>
              Priority
            </label>
            <select
              id="filter-priority"
              value={filters.priority}
              onChange={(e) => handleFilterChange('priority', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            >
              <option value="">All Priorities</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-complexity" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '2px' }}>
              Complexity
            </label>
            <select
              id="filter-complexity"
              value={filters.complexity}
              onChange={(e) => handleFilterChange('complexity', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            >
              <option value="">All Complexities</option>
              <option value="Simple">Simple</option>
              <option value="Complex">Complex</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-search" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '2px' }}>
              Case ID Search
            </label>
            <input
              id="filter-search"
              type="text"
              placeholder="e.g. C-101"
              value={filters.q}
              onChange={(e) => handleFilterChange('q', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
          </div>
        </div>
      </div>}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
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
        <button
          type="button"
          data-testid="tab-risk"
          onClick={() => setActiveTab('risk')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'risk' ? '#0f172a' : 'transparent',
            color: activeTab === 'risk' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Predictive Risk Warnings
        </button>
      </div>

      {loading && (
        <div role="status" style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
          Loading intelligence insights...
        </div>
      )}

      {error && (
        <div role="alert" style={{ padding: '1.5rem', color: '#dc2626', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca' }}>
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
          {activeTab === 'risk' && (
            <div>
              <p className={pageStyles.scopeNote}>Risk warnings cover the full dataset at its last recorded event. Cohort filters apply to the other analysis views.</p>
              {riskNotice && (
                <div role="alert" style={{ padding: '1rem', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, color: '#92400e', marginBottom: '1rem', fontSize: '0.85rem' }}>
                  <strong>Risk Assessment Notice:</strong> {riskNotice}
                </div>
              )}
              <RiskWarningsPanel
                risks={riskData}
                datasetLabel={sourceLabel}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
