'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';
import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import { ExecutiveDashboardView } from './ExecutiveDashboardView';
import type { ExecutiveFilterValues } from './ExecutiveFilters';
import type { ExecutiveDashboardPayload } from './types';

const INITIAL_FILTERS: ExecutiveFilterValues = {
  status: '',
  priority: '',
  complexity: '',
  site: '',
  channel: '',
  q: '',
};

interface LoadedExecutiveState {
  datasetId: string;
  query: string;
  data: ExecutiveDashboardPayload | null;
  error: string | null;
}

export function LiveExecutiveDashboard() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [filters, setFilters] = useState<ExecutiveFilterValues>(INITIAL_FILTERS);
  const [loadedState, setLoadedState] = useState<LoadedExecutiveState | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const reqSeqRef = useRef<number>(0);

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
    if (!activeDatasetId || workspaceStatus !== 'ready') return;

    const controller = new AbortController();
    const currentSeq = ++reqSeqRef.current;
    const currentDatasetId = activeDatasetId;
    const currentQuery = filterQueryString;

    fetch(`/api/v1/datasets/${currentDatasetId}/executive${currentQuery}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Executive API returned HTTP ${res.status}`);
        }
        const json = await res.json();
        if (currentSeq === reqSeqRef.current && !controller.signal.aborted) {
          setLoadedState({
            datasetId: currentDatasetId,
            query: currentQuery,
            data: json.data ?? null,
            error: null,
          });
        }
      })
      .catch((err: unknown) => {
        if (currentSeq === reqSeqRef.current && !controller.signal.aborted) {
          setLoadedState({
            datasetId: currentDatasetId,
            query: currentQuery,
            data: null,
            error: err instanceof Error ? err.message : 'Failed to load executive intelligence.',
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus, filterQueryString, reloadToken]);

  const loading =
    workspaceStatus === 'ready' &&
    Boolean(activeDatasetId) &&
    (loadedState === null ||
      loadedState.datasetId !== activeDatasetId ||
      loadedState.query !== filterQueryString);

  const data =
    loadedState &&
    loadedState.datasetId === activeDatasetId &&
    loadedState.query === filterQueryString
      ? loadedState.data
      : null;

  const error =
    loadedState &&
    loadedState.datasetId === activeDatasetId &&
    loadedState.query === filterQueryString
      ? loadedState.error
      : null;

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
  }, []);

  const handleRetry = useCallback(() => {
    setLoadedState(null);
    setReloadToken((t) => t + 1);
  }, []);

  const handleRunCustomSimulation = async (activity: string, fraction: number) => {
    if (!activeDatasetId) return;
    try {
      const res = await fetch(`/api/v1/datasets/${activeDatasetId}/executive${filterQueryString}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity, fraction }),
      });
      if (res.ok) {
        setReloadToken((t) => t + 1);
      }
    } catch {
      // Handled gracefully
    }
  };

  return (
    <DatasetGate
      title="Executive Intelligence"
      description="Process health, governance compliance, operational bottlenecks, and verified improvement actions"
    >
      <ExecutiveDashboardView
        data={data}
        loading={loading}
        error={error}
        filters={filters}
        onFilterChange={setFilters}
        onResetFilters={handleResetFilters}
        onRetry={handleRetry}
        onRunCustomSimulation={handleRunCustomSimulation}
      />
    </DatasetGate>
  );
}
