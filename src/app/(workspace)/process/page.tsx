'use client';

import React, { useState, useMemo } from 'react';
import type { NormalizedDataset, Snapshot } from '@/contracts';
import { getSyntheticFixture } from '@/fixtures/synthetic';
import { analyzeProcess } from '@/intelligence/discovery';
import { ProcessGraphViewer } from '@/components/intelligence/graph';

export default function ProcessPage() {
  const [fixture] = useState<{ dataset: NormalizedDataset; snapshot: Snapshot }>(() =>
    getSyntheticFixture()
  );
  const [selectedRoute, setSelectedRoute] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedCohortCases, setSelectedCohortCases] = useState<string[]>([]);

  const cases = useMemo(() => fixture.snapshot.cases, [fixture]);
  const sopSteps = useMemo(() => fixture.dataset.sop, [fixture]);

  // Available routes and statuses for filtering
  const routes = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) {
      if (c.route) set.add(c.route);
    }
    return Array.from(set).sort();
  }, [cases]);

  const statuses = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) {
      if (c.status) set.add(c.status);
    }
    return Array.from(set).sort();
  }, [cases]);

  const filter = useMemo(() => {
    return {
      route: selectedRoute !== 'all' ? selectedRoute : undefined,
      status: selectedStatus !== 'all' ? selectedStatus : undefined,
    };
  }, [selectedRoute, selectedStatus]);

  const discovery = useMemo(() => {
    return analyzeProcess(cases, sopSteps, filter);
  }, [cases, sopSteps, filter]);

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
          Process Discovery
        </h1>
        <p style={{ margin: '6px 0 0 0', fontSize: '0.95rem', color: '#64748b' }}>
          Discover empirical process variants, directly-follows transition graphs, rework loops, and compare against Standard Operating Procedures (SOP).
        </p>
      </div>

      {/* Cohort / Dataset Filter Bar */}
      <div
        style={{
          display: 'flex',
          gap: '1rem',
          flexWrap: 'wrap',
          alignItems: 'center',
          padding: '0.75rem 1rem',
          background: '#f8fafc',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
        }}
      >
        <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#334155' }}>Cohort Filters:</span>
        <label style={{ fontSize: '0.85rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Route:
          <select
            value={selectedRoute}
            onChange={(e) => setSelectedRoute(e.target.value)}
            style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
          >
            <option value="all">All Routes ({routes.length})</option>
            {routes.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <label style={{ fontSize: '0.85rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Status:
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
          >
            <option value="all">All Statuses ({statuses.length})</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        {(selectedRoute !== 'all' || selectedStatus !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSelectedRoute('all');
              setSelectedStatus('all');
            }}
            style={{
              padding: '4px 8px',
              fontSize: '0.8rem',
              borderRadius: 4,
              border: '1px solid #cbd5e1',
              background: '#fff',
              cursor: 'pointer',
            }}
          >
            Reset Filters
          </button>
        )}

        {selectedCohortCases.length > 0 && (
          <span style={{ marginLeft: 'auto', fontSize: '0.85rem', color: '#2563eb', fontWeight: 500 }}>
            Active cohort selection: {selectedCohortCases.length} cases
          </span>
        )}
      </div>

      {/* Main Process Graph & Variants Viewer */}
      <ProcessGraphViewer
        graph={discovery.graph}
        variants={discovery.variants}
        sopSteps={discovery.sopSteps}
        onSelectCohort={(caseIds) => setSelectedCohortCases(caseIds)}
      />
    </div>
  );
}
