'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import type { ReplaySnapshot, ReplayTimeline, Risk } from '@/contracts/handoff';
import { useOptionalWorkspaceDataset } from '@/components/workspace/navigation/DatasetContext';

export default function ReplayPage() {
  const workspace = useOptionalWorkspaceDataset();
  const activeDatasetId = workspace?.activeDatasetId ?? null;
  const workspaceStatus = workspace?.status ?? 'ready';

  const [timeline, setTimeline] = useState<ReplayTimeline | null>(null);
  const [snapshot, setSnapshot] = useState<ReplaySnapshot | null>(null);
  const [cursor, setCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);

  const isMatchingDataset = timeline?.datasetId === activeDatasetId;
  const loading = !isMatchingDataset && workspaceStatus === 'ready' && !!activeDatasetId && !error;

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Stop playback and clear timers
  const stopPlayback = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  // Fetch snapshot at exact cursor
  const fetchSnapshot = useCallback(
    async (datasetId: string, cursorMs: number) => {
      try {
        const res = await fetch(`/api/v1/datasets/${datasetId}/replay?cursor=${cursorMs}`);
        if (!res.ok) {
          throw new Error(`Failed to load replay snapshot: HTTP ${res.status}`);
        }
        const body = (await res.json()) as { data: ReplaySnapshot };
        setSnapshot(body.data);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Error fetching replay state.');
      }
    },
    []
  );

  const [prevDatasetId, setPrevDatasetId] = useState(activeDatasetId);

  // Reset state on dataset change
  if (prevDatasetId !== activeDatasetId) {
    setPrevDatasetId(activeDatasetId);
    setSnapshot(null);
    setTimeline(null);
    setError(null);
    setIsPlaying(false);
  }

  // Load timeline when dataset changes
  useEffect(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!activeDatasetId || workspaceStatus !== 'ready') {
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    fetch(`/api/v1/datasets/${activeDatasetId}/replay`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Digital twin replay is unavailable for this dataset.');
        }
        return res.json() as Promise<{ data: ReplayTimeline }>;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setTimeline(body.data);
        const minMs = body.data.minMs ?? 0;
        setCursor(minMs);
        void fetchSnapshot(activeDatasetId, minMs);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize replay timeline.');
      });

    return () => {
      controller.abort();
      stopPlayback();
    };
  }, [activeDatasetId, workspaceStatus, stopPlayback, fetchSnapshot]);

  // Handle Playback Interval
  useEffect(() => {
    if (!isPlaying || !timeline || timeline.minMs === null || timeline.maxMs === null) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const maxMs = timeline.maxMs;
    const intervalMs = 200;
    const stepSize = Math.max(100, Math.round(((maxMs - timeline.minMs) / 100) * speed));

    timerRef.current = setInterval(() => {
      setCursor((prevCursor) => {
        const nextCursor = Math.min(maxMs, prevCursor + stepSize);
        if (activeDatasetId) {
          void fetchSnapshot(activeDatasetId, nextCursor);
        }
        if (nextCursor >= maxMs) {
          stopPlayback();
        }
        return nextCursor;
      });
    }, intervalMs);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, speed, timeline, activeDatasetId, fetchSnapshot, stopPlayback]);

  // Handle manual scrub
  const handleSeek = (newCursor: number) => {
    stopPlayback();
    setCursor(newCursor);
    if (activeDatasetId) {
      void fetchSnapshot(activeDatasetId, newCursor);
    }
  };

  const handleStep = (delta: number) => {
    if (!timeline || timeline.minMs === null || timeline.maxMs === null) return;
    stopPlayback();
    const stepSize = Math.max(100, Math.round((timeline.maxMs - timeline.minMs) / 50));
    const nextCursor = Math.max(timeline.minMs, Math.min(timeline.maxMs, cursor + delta * stepSize));
    setCursor(nextCursor);
    if (activeDatasetId) {
      void fetchSnapshot(activeDatasetId, nextCursor);
    }
  };

  if (workspaceStatus === 'unavailable') {
    return (
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem' }}>
        <div role="alert" style={{ padding: '1.5rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#dc2626' }}>
          <strong>Unavailable:</strong> Dataset service is unavailable.
        </div>
      </div>
    );
  }

  if (workspaceStatus === 'empty' || !activeDatasetId) {
    return (
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem' }}>
        <div style={{ padding: '2.5rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: '#64748b' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>Historical Digital Twin Replay</h2>
          <p style={{ margin: 0 }}>Upload and select a dataset to inspect as-of process states and historical lifecycle replays.</p>
        </div>
      </div>
    );
  }

  const formatTs = (ms: number) => {
    if (!ms || !Number.isFinite(ms)) return '00:00:00';
    return new Date(ms).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
    });
  };

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
              Historical Digital Twin & Timeline Replay
            </h1>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 9999,
                background: '#fef3c7',
                color: '#92400e',
                border: '1px solid #fde68a',
              }}
            >
              Historical data only
            </span>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>
            Strict as-of state reconstruction. A case waiting between completed steps remains classified as waiting until defensible terminal evidence is observed.
          </p>
        </div>
        <div style={{ background: '#0f172a', color: '#f8fafc', padding: '0.5rem 1rem', borderRadius: 6, fontFamily: 'monospace', fontSize: '0.85rem' }}>
          Historical Clock (Kolkata): {formatTs(cursor)}
        </div>
      </div>

      {loading && (
        <div style={{ padding: '2rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: '#64748b' }}>
          Loading replay timeline...
        </div>
      )}

      {error && (
        <div role="alert" style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#dc2626' }}>
          <strong>Replay Error:</strong> {error}
        </div>
      )}

      {timeline && (
        <>
          {/* Replay Controls Card */}
          <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 6,
                    background: isPlaying ? '#dc2626' : '#0f172a',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(-1)}
                  style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.85rem', cursor: 'pointer' }}
                >
                  ◀ Step Back
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(1)}
                  style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.85rem', cursor: 'pointer' }}
                >
                  Step Forward ▶
                </button>
                <button
                  type="button"
                  onClick={() => handleSeek(timeline.minMs ?? 0)}
                  style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.85rem', cursor: 'pointer' }}
                >
                  Reset
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Speed:</span>
                {[1, 2, 5, 10].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSpeed(s)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 4,
                      border: '1px solid #cbd5e1',
                      background: speed === s ? '#0f172a' : '#ffffff',
                      color: speed === s ? '#ffffff' : '#334155',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            {/* Scrubber Slider */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#64748b', marginBottom: '4px' }}>
                <span>Start: {formatTs(timeline.minMs ?? 0)}</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>Current As-Of: {formatTs(cursor)}</span>
                <span>End: {formatTs(timeline.maxMs ?? 0)}</span>
              </div>
              <input
                type="range"
                min={timeline.minMs ?? 0}
                max={timeline.maxMs ?? 0}
                value={cursor}
                onChange={(e) => handleSeek(Number(e.target.value))}
                style={{ width: '100%', cursor: 'pointer' }}
              />
            </div>
          </div>

          {/* Snapshot State Card */}
          {snapshot && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Counts Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>WAITING CASES</span>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0284c7', marginTop: '4px' }}>
                    {snapshot.counts.waiting}
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Awaiting subsequent steps</span>
                </div>

                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>PROCESSING CASES</span>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#16a34a', marginTop: '4px' }}>
                    {snapshot.counts.processing}
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Active step running</span>
                </div>

                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>COMPLETED CASES</span>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#334155', marginTop: '4px' }}>
                    {snapshot.counts.completed}
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Defensible terminal evidence</span>
                </div>

                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>UNKNOWN / FUTURE</span>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#94a3b8', marginTop: '4px' }}>
                    {snapshot.counts.unknown}
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Not opened at cursor</span>
                </div>
              </div>

              {/* Elevated Risk Warnings */}
              {snapshot.risks.filter((r) => r.level === 'high').length > 0 && (
                <div style={{ padding: '1rem', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, color: '#92400e' }}>
                  <strong style={{ display: 'block', marginBottom: '4px' }}>
                    Predictive Risk Alert ({snapshot.risks.filter((r) => r.level === 'high').length} cases with elevated delay risk):
                  </strong>
                  <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.85rem' }}>
                    {snapshot.risks
                      .filter((r) => r.level === 'high')
                      .slice(0, 5)
                      .map((r: Risk) => (
                        <li key={r.caseId}>
                          <strong>{r.caseId}</strong>: observed elapsed {r.elapsedMin} min exceeds historical P90 benchmark ({r.p90} min) in cohort &quot;{r.cohort}&quot;.
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              {/* Active Cases Replay Table */}
              <div style={{ background: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                <div style={{ padding: '1rem', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                    As-Of Case Digital Twin Roster ({snapshot.cases.length} Total Registered Cases)
                  </h3>
                </div>
                <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f1f5f9', color: '#475569' }}>
                        <th style={{ padding: '8px 12px' }}>Case ID</th>
                        <th style={{ padding: '8px 12px' }}>Replay State</th>
                        <th style={{ padding: '8px 12px' }}>Completed Activities</th>
                        <th style={{ padding: '8px 12px' }}>Observed Elapsed</th>
                        <th style={{ padding: '8px 12px' }}>Evidence IDs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.cases.slice(0, 50).map((c) => (
                        <tr key={c.caseId} style={{ borderBottom: '1px solid #e2e8f0' }}>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>{c.caseId}</td>
                          <td style={{ padding: '8px 12px' }}>
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: 4,
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                background:
                                  c.state === 'processing'
                                    ? '#dcfce7'
                                    : c.state === 'waiting'
                                      ? '#e0f2fe'
                                      : c.state === 'completed'
                                        ? '#f1f5f9'
                                        : '#f3f4f6',
                                color:
                                  c.state === 'processing'
                                    ? '#15803d'
                                    : c.state === 'waiting'
                                      ? '#0369a1'
                                      : c.state === 'completed'
                                        ? '#334155'
                                        : '#64748b',
                              }}
                            >
                              {c.state}
                            </span>
                          </td>
                          <td style={{ padding: '8px 12px' }}>{c.activities.length ? c.activities.join(' ➔ ') : 'None'}</td>
                          <td style={{ padding: '8px 12px' }}>{c.elapsedMin !== null ? `${c.elapsedMin} min` : 'N/A'}</td>
                          <td style={{ padding: '8px 12px', color: '#64748b', fontSize: '0.75rem' }}>
                            {c.eventIds.slice(0, 3).join(', ')}{c.eventIds.length > 3 ? '...' : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
