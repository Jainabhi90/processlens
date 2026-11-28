'use client';

import React, { useEffect, useState, useTransition } from 'react';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { OptimizationAnalysisResult } from '@/intelligence/optimization';
import { BottleneckDashboard } from '@/components/intelligence/analytics';
import { RouteOptimizationPanel } from '@/components/intelligence/optimization';

export default function IntelligencePage() {
  const [activeTab, setActiveTab] = useState<'analytics' | 'optimization'>('analytics');
  const [analytics, setAnalytics] = useState<ProcessAnalyticsSummary | null>(null);
  const [optimization, setOptimization] = useState<OptimizationAnalysisResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;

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
          return Promise.all([
            fetch(`/api/v1/datasets/${firstDataset}/analytics`).then((r) => r.json()),
            fetch(`/api/v1/datasets/${firstDataset}/alternatives`).then((r) => r.json()),
          ]).then(([analyticsRes, optRes]) => {
            if (cancelled) return;
            if (analyticsRes.data) {
              setAnalytics(analyticsRes.data);
            }
            if (optRes.data) {
              setOptimization(optRes.data);
            }
            setSourceLabel(`Production API (Dataset: ${firstDataset})`);
            setLoading(false);
          });
        } else {
          setAnalytics(null);
          setOptimization(null);
          setSourceLabel('No persisted dataset selected');
          setError('Upload and select a dataset to view intelligence insights.');
          setLoading(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setAnalytics(null);
        setOptimization(null);
        setSourceLabel('Dataset API unavailable');
        setError('Intelligence insights are unavailable until a persisted dataset can be loaded.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = () => {
    startTransition(() => {
      setLoading(true);
      setError(null);
      fetch('/api/v1/datasets')
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          const first = body?.data?.[0]?.id;
          if (first) {
            return Promise.all([
              fetch(`/api/v1/datasets/${first}/analytics`).then((r) => r.json()),
              fetch(`/api/v1/datasets/${first}/alternatives`).then((r) => r.json()),
            ]).then(([analyticsRes, optRes]) => {
              if (analyticsRes.data) setAnalytics(analyticsRes.data);
              if (optRes.data) setOptimization(optRes.data);
              setSourceLabel(`Production API (Dataset: ${first})`);
            });
          }
          setAnalytics(null);
          setOptimization(null);
          setSourceLabel('No persisted dataset selected');
          setError('Upload and select a dataset to view intelligence insights.');
        })
        .catch(() => {
          setAnalytics(null);
          setOptimization(null);
          setSourceLabel('Dataset API unavailable');
          setError('Intelligence insights are unavailable until a persisted dataset can be loaded.');
        })
        .finally(() => setLoading(false));
    });
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Process Intelligence & Optimization
          </h1>
          <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
            Bottleneck diagnostics, performance distributions, and compliance-aware route optimization.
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

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.5rem' }}>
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
      </div>

      {loading && (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>
          Loading intelligence insights...
        </div>
      )}

      {error && (
        <div style={{ padding: '1.5rem', color: '#dc2626', background: '#fef2f2', borderRadius: 8, border: '1px solid #fecaca' }}>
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
        </>
      )}
    </div>
  );
}
