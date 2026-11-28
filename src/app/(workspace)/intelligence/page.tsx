'use client';

import React, { useEffect, useState, useTransition, useMemo } from 'react';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { OptimizationAnalysisResult } from '@/intelligence/optimization';
import type { RootCauseInvestigationSummary } from '@/intelligence/root-cause';
import type { PredictiveRiskAssessment } from '@/intelligence/prediction';
import { BottleneckDashboard } from '@/components/intelligence/analytics';
import { RouteOptimizationPanel } from '@/components/intelligence/optimization';
import { RootCauseInvestigationView } from '@/components/intelligence/root-cause';
import { RiskWarningsPanel } from '@/components/intelligence/prediction';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

type IntelligenceTab = 'analytics' | 'optimization' | 'root_cause' | 'risk';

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
    rootCause: RootCauseInvestigationSummary | null;
    riskAssessments: PredictiveRiskAssessment[] | null;
    riskNotice: string | null;
    sourceLabel: string;
    error: string | null;
  }>({
    datasetId: null,
    analytics: null,
    optimization: null,
    rootCause: null,
    riskAssessments: null,
    riskNotice: null,
    sourceLabel: '',
    error: null,
  });

  const [refreshCount, setRefreshCount] = useState(0);
  const [isPending, startTransition] = useTransition();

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

    const fetchAnalytics = fetch(`/api/v1/datasets/${activeDatasetId}/analytics`, {
      signal: controller.signal,
    }).then(async (res) => (res.ok ? res.json() : { data: null }));

    const fetchOptimization = fetch(`/api/v1/datasets/${activeDatasetId}/alternatives`, {
      signal: controller.signal,
    }).then(async (res) => (res.ok ? res.json() : { data: null }));

    const fetchRootCause = fetch(`/api/v1/datasets/${activeDatasetId}/root-cause${filterQueryString}`, {
      signal: controller.signal,
    }).then(async (res) => (res.ok ? res.json() : { data: null }));

    const fetchRisk = fetch(`/api/v1/datasets/${activeDatasetId}/risk`, {
      signal: controller.signal,
    }).then(async (res) => {
      if (res.ok) {
        const json = await res.json();
        return { data: json.data ?? [], notice: null };
      }
      if (res.status === 501) {
        return {
          data: [],
          notice: 'Risk prediction endpoint returned 501 Not Implemented (pending upstream AG-02 integration).',
        };
      }
      return { data: [], notice: `Risk API returned HTTP ${res.status}` };
    });

    Promise.all([fetchAnalytics, fetchOptimization, fetchRootCause, fetchRisk])
      .then(([analyticsJson, optJson, rootCauseJson, riskResult]) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) {
          return;
        }

        setLoadedState({
          datasetId: currentDatasetId,
          analytics: analyticsJson?.data ?? null,
          optimization: optJson?.data ?? null,
          rootCause: rootCauseJson?.data ?? null,
          riskAssessments: riskResult?.data ?? null,
          riskNotice: riskResult?.notice ?? null,
          sourceLabel: activeDataset?.name ?? `Production API (Dataset: ${currentDatasetId})`,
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
          rootCause: null,
          riskAssessments: null,
          riskNotice: null,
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
  }, [activeDatasetId, workspaceStatus, refreshCount, filterQueryString, activeDataset?.name]);

  const isMatchingDataset = loadedState.datasetId === activeDatasetId;
  const analytics = isMatchingDataset ? loadedState.analytics : null;
  const optimization = isMatchingDataset ? loadedState.optimization : null;
  const rootCause = isMatchingDataset ? loadedState.rootCause : null;
  const riskAssessments = isMatchingDataset ? loadedState.riskAssessments : null;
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

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Process Intelligence & Optimization
          </h1>
          <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
            Bottleneck diagnostics, root-cause investigation, route optimization, and evidence-backed predictive risk warnings.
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
      <div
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
          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
            Cohort Filters (Canonical AR-03 / Chapter 33)
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              style={{
                fontSize: '0.8rem',
                color: '#dc2626',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Reset Filters
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem' }}>
          <div>
            <label htmlFor="filter-status" style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: '2px' }}>
              Status
            </label>
            <select
              id="filter-status"
              aria-label="Filter status"
              value={filters.status}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            >
              <option value="">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="in_progress">In Progress</option>
              <option value="invalid">Invalid</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-priority" style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: '2px' }}>
              Priority
            </label>
            <input
              id="filter-priority"
              aria-label="Filter priority"
              placeholder="e.g. High"
              value={filters.priority}
              onChange={(e) => handleFilterChange('priority', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div>
            <label htmlFor="filter-complexity" style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: '2px' }}>
              Complexity
            </label>
            <input
              id="filter-complexity"
              aria-label="Filter complexity"
              placeholder="e.g. Simple"
              value={filters.complexity}
              onChange={(e) => handleFilterChange('complexity', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div>
            <label htmlFor="filter-site" style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: '2px' }}>
              Site
            </label>
            <input
              id="filter-site"
              aria-label="Filter site"
              placeholder="e.g. IN-DEL"
              value={filters.site}
              onChange={(e) => handleFilterChange('site', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div>
            <label htmlFor="filter-channel" style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: '2px' }}>
              Channel
            </label>
            <input
              id="filter-channel"
              aria-label="Filter channel"
              placeholder="e.g. Portal"
              value={filters.channel}
              onChange={(e) => handleFilterChange('channel', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div>
            <label htmlFor="filter-search" style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginBottom: '2px' }}>
              Search Case ID
            </label>
            <input
              id="filter-search"
              aria-label="Search case ID"
              placeholder="Filter by ID..."
              value={filters.q}
              onChange={(e) => handleFilterChange('q', e.target.value)}
              style={{ width: '100%', padding: '6px 8px', fontSize: '0.85rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>
        </div>
      </div>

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
          onClick={() => setActiveTab('root_cause')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'root_cause' ? '#0f172a' : 'transparent',
            color: activeTab === 'root_cause' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Root Cause Investigation
        </button>

        <button
          type="button"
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

          {activeTab === 'optimization' && optimization && (
            <RouteOptimizationPanel optimization={optimization} />
          )}

          {activeTab === 'root_cause' && (
            rootCause ? (
              <RootCauseInvestigationView summary={rootCause} datasetLabel={sourceLabel} />
            ) : (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
                Root-cause investigation data is currently unavailable for this dataset.
              </div>
            )
          )}

          {activeTab === 'risk' && (
            riskAssessments && riskAssessments.length > 0 ? (
              <RiskWarningsPanel assessments={riskAssessments} datasetLabel={sourceLabel} />
            ) : (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
                {riskNotice ? (
                  <div>
                    <strong>Upstream Status:</strong> {riskNotice}
                  </div>
                ) : (
                  <div>No predictive risk alerts detected for this dataset cohort.</div>
                )}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
