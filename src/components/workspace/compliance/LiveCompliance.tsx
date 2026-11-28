'use client';
import { useEffect, useState } from 'react';
import type { ConformanceResult } from '@/contracts';
import { useWorkspaceDataset } from '../navigation/DatasetContext';
import { DatasetGate } from '../onboarding/DatasetGate';
import { getDatasetScopedCaseHref } from '../cases';
import { adaptConformanceToComplianceData } from './adapter';
import { ComplianceView } from './ComplianceView';
import type { ComplianceViewState } from './types';

export function LiveCompliance() {
  const workspace = useWorkspaceDataset();
  const id = workspace.activeDatasetId;
  const [loaded, setLoaded] = useState<{ id: string; state: ComplianceViewState } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!id || workspace.status !== 'ready') return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/v1/datasets/${encodeURIComponent(id)}/compliance`, { signal: controller.signal });
        if (!response.ok) throw new Error('Compliance findings could not be loaded. Please try again.');
        const { data } = await response.json() as { data: { datasetLabel: string; conformance: ConformanceResult[]; cases: { caseId: string; status: string }[] } };
        if (!controller.signal.aborted) setLoaded({ id, state: { status: 'ready', data: adaptConformanceToComplianceData(data.datasetLabel, data.cases.length, data.conformance, data.cases) } });
      } catch (error) {
        if (!controller.signal.aborted) setLoaded({ id, state: { status: 'error', message: error instanceof Error ? error.message : 'Could not load findings.' } });
      }
    })();
    return () => controller.abort();
  }, [id, workspace.status, retry]);
  const state: ComplianceViewState = loaded?.id === id ? loaded.state : { status: 'loading' };
  return <DatasetGate title="Compliance" description="Review process controls, evidence gaps, and the cases that need attention.">
    <ComplianceView state={state.status === 'error' ? { ...state, onRetry: () => setRetry(n => n + 1) } : state}
      getCaseHref={caseId => getDatasetScopedCaseHref(caseId, id)} />
  </DatasetGate>;
}
