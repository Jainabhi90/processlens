'use client';

import React, { useState } from 'react';
import type { SimulationResult } from '@/contracts/handoff';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

export default function SimulatorPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [activity, setActivity] = useState('Approval');
  const [fraction, setFraction] = useState(0.3);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [lastSimulatedDatasetId, setLastSimulatedDatasetId] = useState<string | null>(null);

  const [prevDatasetId, setPrevDatasetId] = useState(activeDatasetId);

  // Reset state on dataset change
  if (prevDatasetId !== activeDatasetId) {
    setPrevDatasetId(activeDatasetId);
    setResult(null);
    setError(null);
  }

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDatasetId || workspaceStatus !== 'ready') return;

    setSimulating(true);
    setError(null);

    const controller = new AbortController();
    const currentDatasetId = activeDatasetId;

    try {
      const response = await fetch(`/api/v1/datasets/${activeDatasetId}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interventions: [
            {
              kind: 'reduceWait',
              activity: activity.trim(),
              fraction: Number(fraction),
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error?.message ?? `Simulation failed with HTTP status ${response.status}.`
        );
      }

      const body = (await response.json()) as { data: SimulationResult };
      if (currentDatasetId === activeDatasetId) {
        setResult(body.data);
        setLastSimulatedDatasetId(currentDatasetId);
      }
    } catch (err: unknown) {
      if (currentDatasetId === activeDatasetId) {
        setError(err instanceof Error ? err.message : 'Simulation failed unexpectedly.');
      }
    } finally {
      if (currentDatasetId === activeDatasetId) {
        setSimulating(false);
      }
    }
  };

  if (workspaceStatus === 'unavailable') {
    return (
      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '1.5rem' }}>
        <div role="alert" style={{ padding: '1.5rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#dc2626' }}>
          <strong>Unavailable:</strong> Dataset service is unavailable.
        </div>
      </div>
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return (
      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '1.5rem' }}>
        <div style={{ padding: '2.5rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: '#64748b' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>Process Simulation</h2>
          <p style={{ margin: 0 }}>Upload and select a dataset to run queue-reduction and workflow sensitivity simulations.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
          Process Simulator & Sensitivity Analysis
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>
          Evaluate bounded queue-reduction interventions while enforcing compliance boundaries and source immutability.
        </p>
      </div>

      {/* Simulation Configuration Form */}
      <form
        onSubmit={handleRunSimulation}
        style={{
          background: '#ffffff',
          padding: '1.25rem',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
          Intervention Setup
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
          <div>
            <label htmlFor="target-activity" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
              Target Activity
            </label>
            <input
              id="target-activity"
              type="text"
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              placeholder="e.g. Approval"
              required
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                fontSize: '0.9rem',
              }}
            />
          </div>

          <div>
            <label htmlFor="reduction-fraction" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
              Wait Reduction ({Math.round(fraction * 100)}%)
            </label>
            <input
              id="reduction-fraction"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={fraction}
              onChange={(e) => setFraction(Number(e.target.value))}
              style={{ width: '100%', marginTop: '6px' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="submit"
            disabled={simulating}
            style={{
              padding: '8px 18px',
              borderRadius: 6,
              background: simulating ? '#94a3b8' : '#0f172a',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '0.9rem',
              border: 'none',
              cursor: simulating ? 'not-allowed' : 'pointer',
            }}
          >
            {simulating ? 'Simulating...' : 'Run Simulation'}
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#dc2626' }}>
          <strong>Simulation Error:</strong> {error}
        </div>
      )}

      {/* Results Section */}
      {result && lastSimulatedDatasetId === activeDatasetId && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Metrics Overview */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>COHORT POPULATION</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
                {result.baseline.sampleSize} Cases
              </div>
              <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                {result.affectedCaseIds.length} affected, {result.rejectedCaseIds.length} rejected
              </span>
            </div>

            <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>TOTAL QUEUE TIME</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
                {result.projected.totalQueueMin !== null ? `${result.projected.totalQueueMin} min` : 'N/A'}
              </div>
              <span style={{ fontSize: '0.8rem', color: result.delta.queueMin && result.delta.queueMin < 0 ? '#16a34a' : '#64748b' }}>
                {result.delta.queueMin !== null
                  ? result.delta.queueMin < 0
                    ? `Saved ${Math.abs(result.delta.queueMin)} min`
                    : `+${result.delta.queueMin} min`
                  : 'No reduction'}
              </span>
            </div>

            <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>MEDIAN ELAPSED</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
                {result.projected.elapsed.median !== null ? `${result.projected.elapsed.median} min` : 'N/A'}
              </div>
              <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Baseline: {result.baseline.elapsed.median !== null ? `${result.baseline.elapsed.median} min` : 'N/A'}
              </span>
            </div>
          </div>

          {/* Rejected Cases Warning */}
          {result.rejectedCaseIds.length > 0 && (
            <div style={{ padding: '1rem', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, color: '#92400e', fontSize: '0.85rem' }}>
              <strong>Safety Guard:</strong> {result.rejectedCaseIds.length} case(s) were excluded from projection due to timing overlaps, incomplete evidence, or missing mandatory controls: {result.rejectedCaseIds.slice(0, 10).join(', ')}{result.rejectedCaseIds.length > 10 ? '...' : ''}.
            </div>
          )}

          {/* Assumptions & Limitations */}
          <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>
              Methodology Assumptions & Observational Limitations
            </h3>
            <ul style={{ margin: '0 0 0.75rem', paddingLeft: '1.25rem', fontSize: '0.85rem', color: '#475569' }}>
              {result.assumptions.map((a, i) => (
                <li key={`a-${i}`}>{a}</li>
              ))}
              {result.limitations.map((l, i) => (
                <li key={`l-${i}`}>{l}</li>
              ))}
            </ul>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic' }}>
              Simulation outcomes are mathematical sensitivity models based on recorded historical timestamps. They do not constitute financial guarantees or causal assertions.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
