'use client';

import React, { useState } from 'react';
import type { RootCauseInvestigationSummary, FindingCategory } from '@/intelligence/root-cause/types';
import { RootCauseCard } from './RootCauseCard';
import { HandoffTable } from './HandoffTable';

interface RootCauseViewerProps {
  summary: RootCauseInvestigationSummary;
}

export function RootCauseViewer({ summary }: RootCauseViewerProps) {
  const [selectedCategory, setSelectedCategory] = useState<FindingCategory | 'all'>('all');

  if (!summary || summary.totalCasesAnalyzed === 0) {
    return (
      <div style={{ padding: '2.5rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: '#64748b' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>
          No Root Cause Data Available
        </h3>
        <p style={{ margin: 0, fontSize: '0.9rem' }}>
          Insufficient case records to evaluate empirical cohorts or delay patterns.
        </p>
      </div>
    );
  }

  const filteredHypotheses =
    selectedCategory === 'all'
      ? summary.hypotheses
      : summary.hypotheses.filter((h) => h.category === selectedCategory);

  const categories: Array<{ id: FindingCategory | 'all'; label: string; count: number }> = [
    { id: 'all', label: 'All Findings', count: summary.hypotheses.length },
    {
      id: 'cohort_delay',
      label: 'Cohort Delays',
      count: summary.hypotheses.filter((h) => h.category === 'cohort_delay').length,
    },
    {
      id: 'department_handoff',
      label: 'Department Handoffs',
      count: summary.hypotheses.filter((h) => h.category === 'department_handoff').length,
    },
    {
      id: 'rework_loop',
      label: 'Rework Loops',
      count: summary.hypotheses.filter((h) => h.category === 'rework_loop').length,
    },
    {
      id: 'route_deviation',
      label: 'Route Deviations',
      count: summary.hypotheses.filter((h) => h.category === 'route_deviation').length,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Executive Overview Banner */}
      <div
        style={{
          background: '#0f172a',
          color: '#f8fafc',
          padding: '1.25rem 1.5rem',
          borderRadius: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>
              Root Cause Delay & Cohort Investigation
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
              Compare delayed cases with similar cases to decide what to investigate next.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '1.5rem', textAlign: 'right' }}>
            <div>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Analyzed Cases</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{summary.totalCasesAnalyzed}</div>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Delayed Cases</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#f59e0b' }}>
                {summary.delayedCasesCount}
              </div>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Baseline Cases</span>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#10b981' }}>
                {summary.baselineCasesCount}
              </div>
            </div>
          </div>
        </div>

        <details style={{ fontSize: '.8rem', color: '#cbd5e1' }}><summary style={{ cursor: 'pointer' }}>How to read these findings</summary><p>These are measured associations, not proven causes. Review source cases before changing the process. Individual employee performance is not assessed.</p></details>
      </div>

      {/* Insufficient Evidence Warning Banner (if any) */}
      {summary.insufficientEvidenceCount > 0 && (
        <div
          role="status"
          style={{
            padding: '0.85rem 1rem',
            background: '#fffbeb',
            borderRadius: 8,
            border: '1px solid #fcd34d',
            color: '#92400e',
            fontSize: '0.85rem',
          }}
        >
          <strong>Limited evidence: </strong>
          {summary.insufficientEvidenceCount} comparisons have too few cases. Treat them as exploratory; check the sample requirement in each finding.
        </div>
      )}

      {/* Department Handoff Matrix Section */}
      {summary.handoffReport && summary.handoffReport.totalHandoffs > 0 && (
        <details><summary style={{ cursor:'pointer', fontWeight:600 }}>Department Handoff Dynamics</summary><HandoffTable report={summary.handoffReport} /></details>
      )}

      {/* Hypotheses Category Filter Tabs */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Observed Findings & Root-Cause Hypotheses ({filteredHypotheses.length})
          </h3>

          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                data-testid={`filter-${cat.id}`}
                onClick={() => setSelectedCategory(cat.id)}
                aria-pressed={selectedCategory === cat.id}
                style={{
                  padding: '5px 12px',
                  borderRadius: 6,
                  fontSize: '0.8rem',
                  fontWeight: selectedCategory === cat.id ? 700 : 500,
                  border: selectedCategory === cat.id ? '1px solid #0f172a' : '1px solid #e2e8f0',
                  background: selectedCategory === cat.id ? '#0f172a' : '#ffffff',
                  color: selectedCategory === cat.id ? '#ffffff' : '#475569',
                  cursor: 'pointer',
                }}
              >
                {cat.label} ({cat.count})
              </button>
            ))}
          </div>
        </div>

        {/* Hypotheses List */}
        {filteredHypotheses.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: '#64748b' }}>
            No hypotheses identified in the selected category.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {filteredHypotheses.filter(h => h.status === 'sufficient_evidence').map(h => <RootCauseCard key={h.id} hypothesis={h} />)}
            {!filteredHypotheses.some(h => h.status === 'sufficient_evidence') ? <p style={{color:'#475569', margin:0}}>No comparison in this view has enough evidence of a clear difference. You can review the exploratory results below.</p> : null}
            {filteredHypotheses.some(h => h.status !== 'sufficient_evidence') ? <details><summary style={{cursor:'pointer',fontWeight:600}}>Exploratory comparisons ({filteredHypotheses.filter(h => h.status !== 'sufficient_evidence').length})</summary><div style={{display:'grid',gap:'1rem',marginTop:'1rem'}}>{filteredHypotheses.filter(h => h.status !== 'sufficient_evidence').map(h => <RootCauseCard key={h.id} hypothesis={h} />)}</div></details> : null}
          </div>
        )}
      </div>
    </div>
  );
}
