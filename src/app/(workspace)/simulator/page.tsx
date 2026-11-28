'use client';

import React, { useEffect, useState, useTransition } from 'react';
import type { SimulationResult as CanonicalSimulationResult } from '@/contracts';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import { SimulationDashboard } from '@/components/intelligence/simulation';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

export default function SimulatorPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [loadedState, setLoadedState] = useState<{
    datasetId: string | null;
    activities: string[];
    error: string | null;
  }>({
    datasetId: null,
    activities: [],
    error: null,
  });

  const [selectedActivity, setSelectedActivity] = useState<string>('');
  const [waitReductionPct, setWaitReductionPct] = useState<number>(30); // 30% default
  const [simulationResult, setSimulationResult] = useState<CanonicalSimulationResult | null>(null);
  const [simulating, setSimulating] = useState<boolean>(false);
  const [simError, setSimError] = useState<string | null>(null);

  const [, startTransition] = useTransition();

  // Load available activities from analytics endpoint when dataset changes
  useEffect(() => {
    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;

    fetch(`/api/v1/datasets/${activeDatasetId}/analytics`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Analytics API error: ${res.status}`);
        const json = await res.json();
        const analytics = json.data as ProcessAnalyticsSummary | undefined;
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) return;

        const actNames = analytics && analytics.activities ? Object.keys(analytics.activities) : [];
        setLoadedState({
          datasetId: currentDatasetId,
          activities: actNames,
          error: null,
        });
        if (actNames.length > 0) {
          setSelectedActivity((prev) => (actNames.includes(prev) ? prev : actNames[0]));
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || currentDatasetId !== activeDatasetId) return;
        setLoadedState({
          datasetId: currentDatasetId,
          activities: [],
          error: err instanceof Error ? err.message : 'Failed to load dataset activities.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId, workspaceStatus]);

  const isMatchingDataset = loadedState.datasetId === activeDatasetId;
  const activities = isMatchingDataset ? loadedState.activities : [];
  const loading = !isMatchingDataset && Boolean(activeDatasetId) && workspaceStatus === 'ready';
  const error = (isMatchingDataset ? loadedState.error : null) || simError;

  const handleRunSimulation = () => {
    if (!activeDatasetId || !selectedActivity) return;

    setSimulating(true);
    setSimError(null);

    const fraction = waitReductionPct / 100;

    fetch(`/api/v1/datasets/${activeDatasetId}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        interventions: [
          {
            kind: 'reduceWait',
            activity: selectedActivity,
            fraction,
          },
        ],
        filter: {
          status: 'Completed',
        },
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error?.message || `Simulation API returned HTTP ${res.status}`);
        }
        const json = await res.json();
        startTransition(() => {
          setSimulationResult(json.data as CanonicalSimulationResult);
        });
      })
      .catch((err: unknown) => {
        setSimError(err instanceof Error ? err.message : 'Simulation failed.');
      })
      .finally(() => {
        setSimulating(false);
      });
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
          What-If Process Simulator
        </h1>
        <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
          Case-level queue reduction projection with verified compliance guardrails and source data immutability.
        </p>
      </div>

      {workspaceStatus === 'empty' || !activeDatasetId ? (
        <div style={{ padding: '2rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', color: '#64748b' }}>
          Please select or import a dataset to configure and execute process simulations.
        </div>
      ) : (
        <>
          {/* Controls Panel */}
          <div style={{ padding: '1.25rem', background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
              Simulation Parameters
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem', alignItems: 'flex-end' }}>
              <div>
                <label htmlFor="sim-activity-select" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Target Queue Activity:
                </label>
                <select
                  id="sim-activity-select"
                  aria-label="Target Queue Activity"
                  value={selectedActivity}
                  onChange={(e) => setSelectedActivity(e.target.value)}
                  disabled={loading || activities.length === 0}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.9rem',
                  }}
                >
                  {activities.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-reduction-input" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Waiting Time Reduction ({waitReductionPct}%):
                </label>
                <input
                  id="sim-reduction-input"
                  aria-label="Waiting Time Reduction"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={waitReductionPct}
                  onChange={(e) => setWaitReductionPct(Number(e.target.value))}
                  style={{ width: '100%', cursor: 'pointer' }}
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleRunSimulation}
                  disabled={loading || simulating || !selectedActivity}
                  style={{
                    width: '100%',
                    padding: '9px 16px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    borderRadius: 6,
                    border: 'none',
                    background: '#0f172a',
                    color: '#ffffff',
                    cursor: loading || simulating || !selectedActivity ? 'not-allowed' : 'pointer',
                    opacity: loading || simulating || !selectedActivity ? 0.6 : 1,
                  }}
                >
                  {simulating ? 'Simulating...' : 'Run Simulation'}
                </button>
              </div>
            </div>

            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              <strong>Notice:</strong> Only valid, non-negative wait intervals on completed, non-overlapping cases are reduced. Mandatory controls, processing times, and source records remain completely unchanged.
            </div>
          </div>

          {error && (
            <div style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#dc2626', fontSize: '0.9rem' }}>
              <strong>Error:</strong> {error}
            </div>
          )}

          {simulationResult && (
            <SimulationDashboard
              result={simulationResult}
              interventionActivity={selectedActivity}
              interventionFraction={waitReductionPct / 100}
            />
          )}
        </>
      )}
    </div>
  );
}
