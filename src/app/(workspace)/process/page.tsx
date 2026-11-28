'use client';

import React, { useEffect, useState } from 'react';
import type { DiscoverySummary } from '@/intelligence/discovery';
import { ProcessGraphViewer } from '@/components/intelligence/graph';

export default function ProcessPage() {
  const [discovery, setDiscovery] = useState<DiscoverySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCohortCases, setSelectedCohortCases] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/datasets')
      .then((response) => {
        if (!response.ok) throw new Error('Dataset service is unavailable.');
        return response.json() as Promise<{ data?: { id: string }[] }>;
      })
      .then((body) => {
        const id = body.data?.[0]?.id;
        if (!id) throw new Error('Upload and select a dataset to view process discovery.');
        return fetch(`/api/v1/datasets/${id}/process`).then((response) => {
          if (!response.ok) throw new Error('Process discovery is unavailable for the selected dataset.');
          return response.json() as Promise<{ data?: DiscoverySummary }>;
        });
      })
      .then((body) => {
        if (!cancelled) {
          setDiscovery(body.data ?? null);
          if (!body.data) setError('No process discovery data is available.');
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Failed to load process discovery.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>Process Discovery</h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>Discover empirical process variants and directly-follows transition graphs from the selected dataset.</p>
      </div>
      {loading && <div role="status" style={{ padding: '3rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 8 }}>Loading process discovery...</div>}
      {!loading && error && <div role="alert" style={{ padding: '1.5rem', color: '#92400e', background: '#fffbeb', borderRadius: 8, border: '1px solid #fcd34d' }}>{error}</div>}
      {!loading && !error && discovery && <ProcessGraphViewer graph={discovery.graph} variants={discovery.variants} sopSteps={discovery.sopSteps} onSelectCohort={setSelectedCohortCases} />}
      {!loading && !error && selectedCohortCases.length > 0 && <p>{selectedCohortCases.length} cases selected.</p>}
    </div>
  );
}
