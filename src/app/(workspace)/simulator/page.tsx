'use client';

import { DatasetGate } from '@/components/workspace/onboarding/DatasetGate';
import pageStyles from '@/components/workspace/IntelligencePage.module.css';
import React, { useEffect, useRef, useState } from 'react';
import type { DiscoverySummary } from '@/intelligence/discovery';
import { formatOverviewNumber } from '@/components/workspace/overview/formatters';
import type { SimulationResult } from '@/contracts/handoff';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

export default function SimulatorPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  if (workspaceStatus !== 'ready' || !activeDatasetId) {
    return <DatasetGate title="Simulator" description="Test how reducing a queue could change completion time.">{null}</DatasetGate>;
  }
  return <SimulatorWorkspace key={activeDatasetId} activeDatasetId={activeDatasetId} />;
}

function SimulatorWorkspace({ activeDatasetId }: { activeDatasetId: string }) {
  const [activity, setActivity] = useState('');
  const [fraction, setFraction] = useState(0.3);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [lastSimulatedDatasetId, setLastSimulatedDatasetId] = useState<string | null>(null);

  const [activities, setActivities] = useState<string[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/v1/datasets/${encodeURIComponent(activeDatasetId)}/process`, { signal: controller.signal })
      .then(async res => { if (!res.ok) throw new Error('Activities could not be loaded. Please reopen the simulator.'); return res.json() as Promise<{ data: DiscoverySummary }>; })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const names = [...new Set(data.graph.nodes.map(node => node.activity))];
        setActivities(names); setActivity(names.find(name => /approval/i.test(name)) ?? names[0] ?? '');
      })
      .catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Activities could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setActivityLoading(false); });
    return () => { controller.abort(); requestRef.current?.abort(); };
  }, [activeDatasetId]);

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDatasetId || !activity || simulating) return;

    setSimulating(true);
    setError(null);

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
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
      if (!controller.signal.aborted && currentDatasetId === activeDatasetId) {
        setResult(body.data);
        setLastSimulatedDatasetId(currentDatasetId);
      }
    } catch (err: unknown) {
      if (!controller.signal.aborted && currentDatasetId === activeDatasetId) {
        setError(err instanceof Error ? err.message : 'Simulation failed unexpectedly.');
      }
    } finally {
      if (!controller.signal.aborted && currentDatasetId === activeDatasetId) {
        setSimulating(false);
      }
    }
  };

  return (
    <div className={pageStyles.page}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 650, margin: 0, color: '#172338' }}>
          Simulator
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>
          Test how reducing a queue could change completion time. Your source data stays unchanged.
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
            <select id="target-activity" value={activity} onChange={event => { setActivity(event.target.value); setResult(null); }}
              disabled={activityLoading || simulating || !activities.length} required
              style={{ width:'100%', padding:'8px 12px', borderRadius:6, border:'1px solid #cbd5e1' }}>
              {activityLoading ? <option value="">Loading activities…</option> : activities.length ? activities.map(name => <option key={name}>{name}</option>) : <option value="">No activities available</option>}
            </select>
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
              onChange={(e) => { setFraction(Number(e.target.value)); setResult(null); }}
              disabled={simulating}
              style={{ width: '100%', marginTop: '6px' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="submit"
            disabled={simulating || activityLoading || !activity}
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
                {result.projected.totalQueueMin !== null ? `${formatOverviewNumber(result.projected.totalQueueMin)} min` : 'N/A'}
              </div>
              <span style={{ fontSize: '0.8rem', color: result.delta.queueMin && result.delta.queueMin < 0 ? '#16a34a' : '#64748b' }}>
                {result.delta.queueMin !== null
                  ? result.delta.queueMin < 0
                    ? `Saved ${formatOverviewNumber(Math.abs(result.delta.queueMin))} min`
                    : `+${formatOverviewNumber(result.delta.queueMin)} min`
                  : 'No reduction'}
              </span>
            </div>

            <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>MEDIAN ELAPSED</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
                {result.projected.elapsed.median !== null ? `${formatOverviewNumber(result.projected.elapsed.median)} min` : 'N/A'}
              </div>
              <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Baseline: {result.baseline.elapsed.median !== null ? `${formatOverviewNumber(result.baseline.elapsed.median)} min` : 'N/A'}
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
