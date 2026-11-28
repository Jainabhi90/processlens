'use client';

import React, { useEffect, useState, useTransition } from 'react';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import { computeProcessAnalytics } from '@/intelligence/analytics';
import { BottleneckDashboard } from '@/components/intelligence/analytics';
import { getSyntheticFixture } from '@/fixtures/synthetic';

export default function IntelligencePage() {
  const [analytics, setAnalytics] = useState<ProcessAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;

    // Check if an actual dataset exists in the database/API first
    fetch('/api/v1/datasets')
      .then((res) => {
        if (!res.ok) {
          throw new Error(`API returned ${res.status}`);
        }
        return res.json();
      })
      .then((body: { data?: { id: string }[] }) => {
        if (cancelled) return;
        const firstDataset = body.data && body.data.length > 0 ? body.data[0].id : null;
        if (firstDataset) {
          // Fetch real dataset analytics
          return fetch(`/api/v1/datasets/${firstDataset}/analytics`)
            .then((r) => r.json())
            .then((resBody) => {
              if (cancelled) return;
              if (resBody.data) {
                setAnalytics(resBody.data);
                setSourceLabel(`Production API (Dataset: ${firstDataset})`);
                setLoading(false);
              } else {
                throw new Error('Analytics not found on dataset');
              }
            });
        } else {
          // Empty / development fallback with visible label
          const fixture = getSyntheticFixture();
          const localAnalytics = computeProcessAnalytics(
            fixture.snapshot.cases,
            fixture.dataset.cases,
            fixture.dataset.events
          );
          setAnalytics(localAnalytics);
          setSourceLabel('Development Fixture (Synthetic Demo)');
          setLoading(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        // In local development before datasets are uploaded, use canonical fixture with clear labeling
        try {
          const fixture = getSyntheticFixture();
          const localAnalytics = computeProcessAnalytics(
            fixture.snapshot.cases,
            fixture.dataset.cases,
            fixture.dataset.events
          );
          setAnalytics(localAnalytics);
          setSourceLabel('Development Fixture (Synthetic Demo)');
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Failed to compute analytics');
        } finally {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = () => {
    startTransition(() => {
      setLoading(true);
      setError(null);
      // re-trigger effect-like reload
      fetch('/api/v1/datasets')
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          const first = body?.data?.[0]?.id;
          if (first) {
            return fetch(`/api/v1/datasets/${first}/analytics`)
              .then((r) => r.json())
              .then((b) => {
                if (b.data) {
                  setAnalytics(b.data);
                  setSourceLabel(`Production API (Dataset: ${first})`);
                }
              });
          }
        })
        .finally(() => setLoading(false));
    });
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Bottleneck & Performance Analytics
          </h1>
          <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
            Accurate waiting and processing time distributions, independent bottleneck rankings, rework frequencies, and cohort aggregations.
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

      {loading && (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
          Loading performance analytics...
        </div>
      )}

      {error && (
        <div style={{ padding: '1.5rem', color: '#dc2626', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca' }}>
          <strong>Error loading analytics:</strong> {error}
        </div>
      )}

      {!loading && !error && analytics && (
        <BottleneckDashboard analytics={analytics} datasetLabel={sourceLabel} />
      )}
    </div>
  );
}
