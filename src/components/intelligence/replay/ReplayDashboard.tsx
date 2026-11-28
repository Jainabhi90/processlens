'use client';

import React, { useEffect, useState } from 'react';
import type {
  ReplayTimelineItem,
  ReplayStateSnapshot,
  ReplaySpeed,
  CaseReplayState,
} from '@/intelligence/replay';
import { formatIstTimestamp, formatCaseMinutes } from '@/components/workspace/cases/formatters';

export interface ReplayDashboardProps {
  datasetId: string;
  datasetLabel?: string;
  initialTimeline?: ReplayTimelineItem[];
  initialSnapshot?: ReplayStateSnapshot;
}

const SPEED_OPTIONS: ReplaySpeed[] = [1, 2, 5, 10];

export function ReplayDashboard({
  datasetId,
  datasetLabel,
  initialTimeline,
  initialSnapshot,
}: ReplayDashboardProps) {
  const [timeline, setTimeline] = useState<ReplayTimelineItem[]>(() => initialTimeline ?? []);
  const [snapshot, setSnapshot] = useState<ReplayStateSnapshot | null>(() => initialSnapshot ?? null);
  const [loading, setLoading] = useState<boolean>(() => !initialTimeline && !initialSnapshot);
  const [error, setError] = useState<string | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const [cursorMs, setCursorMs] = useState<number>(() => {
    if (initialSnapshot?.cursorMs) return initialSnapshot.cursorMs;
    if (initialTimeline && initialTimeline.length > 0) return initialTimeline[0].tsMs;
    return 0;
  });

  const timelineMin = timeline.length > 0 ? timeline[0].tsMs : (snapshot?.minTsMs ?? 0);
  const timelineMax = timeline.length > 0 ? timeline[timeline.length - 1].tsMs : (snapshot?.maxTsMs ?? 0);
  const totalDurationMs = Math.max(0, timelineMax - timelineMin);

  // 1. Initial Timeline Fetch (only if not provided as prop)
  useEffect(() => {
    if (initialTimeline && initialTimeline.length > 0) {
      return;
    }

    const controller = new AbortController();

    fetch(`/api/v1/datasets/${datasetId}/replay`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 501) {
            throw new Error('Replay timeline API returned 501 (Not Implemented - pending upstream AG-02 integration).');
          }
          throw new Error(`Replay API returned HTTP ${res.status}`);
        }
        const json = await res.json();
        const items: ReplayTimelineItem[] = json.data?.timeline ?? json.data ?? [];
        if (!controller.signal.aborted) {
          setTimeline(items);
          if (items.length > 0) {
            setCursorMs(items[0].tsMs);
          }
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load replay timeline.');
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [datasetId, initialTimeline]);

  // 2. Fetch Snapshot when cursorMs changes
  useEffect(() => {
    if (cursorMs <= 0 || initialSnapshot) return;

    const controller = new AbortController();

    fetch(`/api/v1/datasets/${datasetId}/replay?cursor=${cursorMs}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 501) {
            // Gracefully ignore 501 for snapshot
            return;
          }
          throw new Error(`Replay state HTTP ${res.status}`);
        }
        const json = await res.json();
        if (!controller.signal.aborted) {
          setSnapshot(json.data ?? null);
        }
      })
      .catch(() => {
        // Ignored if aborted
      });

    return () => {
      controller.abort();
    };
  }, [cursorMs, datasetId, initialSnapshot]);

  // 3. Playback timer loop
  useEffect(() => {
    if (!isPlaying) return;

    const intervalStepMs = 1000;
    const advancePerTick = Math.max(60000, Math.floor(totalDurationMs / 100)) * speed;

    const timer = setInterval(() => {
      setCursorMs((prev) => {
        const next = prev + advancePerTick;
        if (next >= timelineMax) {
          setIsPlaying(false);
          return timelineMax;
        }
        return next;
      });
    }, intervalStepMs);

    return () => {
      clearInterval(timer);
    };
  }, [isPlaying, speed, timelineMax, totalDurationMs]);

  // Controls Handlers
  const handlePlayPause = () => {
    if (cursorMs >= timelineMax) {
      setCursorMs(timelineMin);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setCursorMs(timelineMin);
  };

  const handleStepBackward = () => {
    setIsPlaying(false);
    const stepSize = Math.max(60000, Math.floor(totalDurationMs / 50));
    setCursorMs((prev) => Math.max(timelineMin, prev - stepSize));
  };

  const handleStepForward = () => {
    setIsPlaying(false);
    const stepSize = Math.max(60000, Math.floor(totalDurationMs / 50));
    setCursorMs((prev) => Math.min(timelineMax, prev + stepSize));
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsPlaying(false);
    const val = Number(e.target.value);
    setCursorMs(val);
  };

  const progressPercent = totalDurationMs > 0
    ? Math.min(100, Math.max(0, ((cursorMs - timelineMin) / totalDurationMs) * 100))
    : 0;

  // Active cases from snapshot
  const casesMap = snapshot?.cases ?? {};
  const activeCases: CaseReplayState[] = Object.values(casesMap).filter(
    (c) => c.state === 'active' || c.state === 'queued'
  );
  const completedCount = snapshot?.completedCasesCount ?? Object.values(casesMap).filter((c) => c.state === 'completed').length;
  const queuedCount = snapshot?.queuedCasesCount ?? Object.values(casesMap).filter((c) => c.state === 'queued').length;
  const activeCount = snapshot?.activeCasesCount ?? Object.values(casesMap).filter((c) => c.state === 'active').length;

  // Recent timeline events up to cursor
  const recentEvents = timeline
    .filter((t) => t.tsMs <= cursorMs)
    .slice(-10)
    .reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Banner / Dataset Identity */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Historical Digital Twin Replay
          </h2>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Deterministic simulation of process state, queue build-ups, and risk warnings at any historical point in time.
          </p>
        </div>

        {datasetLabel && (
          <span style={{ fontSize: '0.8rem', color: '#64748b', background: '#f8fafc', padding: '4px 10px', borderRadius: 4, border: '1px solid #e2e8f0' }}>
            {datasetLabel}
          </span>
        )}
      </div>

      {/* Loading state */}
      {loading && (
        <div role="status" style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 6 }}>
          Loading replay timeline...
        </div>
      )}

      {/* Error / Upstream notice */}
      {error && (
        <div
          role="alert"
          style={{
            padding: '1rem',
            color: '#991b1b',
            background: '#fef2f2',
            borderRadius: 6,
            border: '1px solid #fecaca',
            fontSize: '0.9rem',
          }}
        >
          <strong>Notice:</strong> {error}
        </div>
      )}

      {/* Replay Control Bar */}
      <div
        role="region"
        aria-label="Replay controls"
        style={{
          background: '#0f172a',
          color: '#ffffff',
          borderRadius: 8,
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        {/* Historical Clock & Progress Display */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 600 }}>
              Historical Replay Clock (Asia/Kolkata)
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, fontFamily: 'monospace', color: '#38bdf8', marginTop: '2px' }}>
              {formatIstTimestamp(cursorMs)}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 600 }}>
                Progress
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#f8fafc' }}>
                {progressPercent.toFixed(1)}%
              </div>
            </div>

            {/* Speed Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              {SPEED_OPTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  style={{
                    padding: '4px 8px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    borderRadius: 4,
                    border: '1px solid #334155',
                    background: speed === s ? '#38bdf8' : '#1e293b',
                    color: speed === s ? '#0f172a' : '#94a3b8',
                    cursor: 'pointer',
                  }}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrub / Seek Slider */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <input
            type="range"
            aria-label="Seek timeline timestamp"
            min={timelineMin}
            max={timelineMax > timelineMin ? timelineMax : timelineMin + 1}
            value={cursorMs}
            onChange={handleSeek}
            style={{
              width: '100%',
              cursor: 'pointer',
              accentColor: '#38bdf8',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b' }}>
            <span>{formatIstTimestamp(timelineMin)}</span>
            <span>{formatIstTimestamp(timelineMax)}</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handlePlayPause}
            aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
            style={{
              padding: '8px 18px',
              fontSize: '0.9rem',
              fontWeight: 700,
              borderRadius: 6,
              border: 'none',
              background: isPlaying ? '#f59e0b' : '#38bdf8',
              color: '#0f172a',
              cursor: 'pointer',
            }}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset replay to beginning"
            style={{
              padding: '8px 14px',
              fontSize: '0.85rem',
              borderRadius: 6,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              cursor: 'pointer',
            }}
          >
            Reset
          </button>

          <button
            type="button"
            onClick={handleStepBackward}
            aria-label="Step backward in time"
            style={{
              padding: '8px 12px',
              fontSize: '0.85rem',
              borderRadius: 6,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              cursor: 'pointer',
            }}
          >
            - Step
          </button>

          <button
            type="button"
            onClick={handleStepForward}
            aria-label="Step forward in time"
            style={{
              padding: '8px 12px',
              fontSize: '0.85rem',
              borderRadius: 6,
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              cursor: 'pointer',
            }}
          >
            + Step
          </button>
        </div>
      </div>

      {/* Snapshot KPI Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>
            Active Cases
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0284c7', marginTop: '0.25rem' }}>
            {activeCount}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Processing at cursor</div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>
            Queued Cases
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#d97706', marginTop: '0.25rem' }}>
            {queuedCount}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Opened, waiting for first step</div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>
            Completed Cases
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669', marginTop: '0.25rem' }}>
            {completedCount}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Finished prior to cursor</div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>
            Events Processed
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#475569', marginTop: '0.25rem' }}>
            {snapshot?.processedEventsCount ?? recentEvents.length}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            of {snapshot?.totalEventsCount ?? timeline.length} total events
          </div>
        </div>
      </div>

      {/* Main Grid: Live Cases at Cursor & Event Stream */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '1.5rem' }}>
        {/* Active Cases Table */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Active & Queued Cases ({activeCases.length})
            </h3>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>State at {formatIstTimestamp(cursorMs)}</span>
          </div>

          {activeCases.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 6, fontSize: '0.9rem' }}>
              No active cases in flight at this exact timestamp.
            </div>
          ) : (
            <div style={{ overflowX: 'auto', maxHeight: 420 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                    <th style={{ padding: '8px' }}>Case ID</th>
                    <th style={{ padding: '8px' }}>State</th>
                    <th style={{ padding: '8px' }}>Current Activity</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Elapsed</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Wait</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCases.map((c) => (
                    <tr key={c.caseId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px', fontWeight: 700, color: '#0f172a' }}>{c.caseId}</td>
                      <td style={{ padding: '8px' }}>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: c.state === 'active' ? '#e0f2fe' : '#fef3c7',
                            color: c.state === 'active' ? '#0369a1' : '#b45309',
                            textTransform: 'uppercase',
                          }}
                        >
                          {c.state}
                        </span>
                      </td>
                      <td style={{ padding: '8px', color: '#334155' }}>{c.currentActivity ?? 'Queue wait'}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>
                        {formatCaseMinutes(c.observedElapsedMs !== null ? c.observedElapsedMs / 60000 : null)}
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right', color: '#b91c1c' }}>
                        {formatCaseMinutes(c.observedWaitMs !== null ? c.observedWaitMs / 60000 : null)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Event Feed */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Historical Event Feed
            </h3>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Latest up to cursor</span>
          </div>

          {recentEvents.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 6, fontSize: '0.9rem' }}>
              No events have occurred prior to or at this timestamp.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 420, overflowY: 'auto' }}>
              {recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid #f1f5f9',
                    background: '#f8fafc',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.85rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <strong style={{ color: '#0f172a' }}>Case {ev.caseId}</strong>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '1px 5px',
                          borderRadius: 3,
                          background: ev.type === 'case_opened' ? '#dcfce7' : '#e0e7ff',
                          color: ev.type === 'case_opened' ? '#15803d' : '#4338ca',
                        }}
                      >
                        {ev.type === 'case_opened' ? 'OPENED' : ev.lifecycle}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                      {ev.activity ?? 'Case creation'}
                    </div>
                  </div>

                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', textAlign: 'right' }}>
                    {formatIstTimestamp(ev.tsMs)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
