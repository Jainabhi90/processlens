'use client';

import React, { useState, useMemo } from 'react';
import type { SimulationResult } from '@/contracts/handoff';
import { formatMinutes } from './adapters';

interface CaseBreakdownTableProps {
  result: SimulationResult;
}

export function CaseBreakdownTable({ result }: CaseBreakdownTableProps) {
  const [filterType, setFilterType] = useState<'all' | 'eligible' | 'excluded'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Normalize cases from enriched result
  const cases = useMemo(() => {
    const rawCases = (result as unknown as { cases?: Array<{
      caseId: string;
      eligible: boolean;
      reason: string | null;
      baselineElapsedMin: number | null;
      projectedElapsedMin: number | null;
      baselineWaitMin: number | null;
      projectedWaitMin: number | null;
      waitSavedMin: number | null;
      evidenceIds: string[];
    }> }).cases;

    if (rawCases && Array.isArray(rawCases) && rawCases.length > 0) {
      return rawCases;
    }

    // Fallback constructed from affected and rejected IDs
    const affectedSet = new Set(result.affectedCaseIds);

    const fallbackList = [];
    for (const id of result.affectedCaseIds) {
      fallbackList.push({
        caseId: id,
        eligible: true,
        reason: null,
        baselineElapsedMin: result.baseline.elapsed.median,
        projectedElapsedMin: result.projected.elapsed.median,
        baselineWaitMin: null,
        projectedWaitMin: null,
        waitSavedMin: null,
        evidenceIds: [],
      });
    }

    for (const id of result.rejectedCaseIds) {
      if (!affectedSet.has(id)) {
        fallbackList.push({
          caseId: id,
          eligible: false,
          reason: 'Excluded by safety guard (non-conforming verdict or data quality)',
          baselineElapsedMin: null,
          projectedElapsedMin: null,
          baselineWaitMin: null,
          projectedWaitMin: null,
          waitSavedMin: null,
          evidenceIds: [],
        });
      }
    }

    return fallbackList;
  }, [result]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (filterType === 'eligible' && !c.eligible) return false;
      if (filterType === 'excluded' && c.eligible) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        if (!c.caseId.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [cases, filterType, searchQuery]);

  const eligibleTotal = cases.filter((c) => c.eligible).length;
  const excludedTotal = cases.filter((c) => !c.eligible).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Compliance Constraints Guard Explanation */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Compliance Eligibility Constraints & Evidence Verification
          </h3>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 650,
              padding: '2px 8px',
              borderRadius: 9999,
              background: '#f0fdf4',
              color: '#166534',
              border: '1px solid #bbf7d0',
            }}
          >
            Audit Guard Active
          </span>
        </div>

        <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569', lineHeight: 1.5 }}>
          ProcessLens strictly enforces audit-compliance boundaries during what-if simulations to prevent masking non-conforming process behavior:
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
          <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 6, border: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: '0.8rem', color: '#0f172a', display: 'block', marginBottom: '2px' }}>
              1. Conformance Protection
            </strong>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Cases with non-conforming verdicts (missing mandatory steps or out-of-order execution) are strictly excluded from queue-saving projections.
            </span>
          </div>

          <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 6, border: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: '0.8rem', color: '#0f172a', display: 'block', marginBottom: '2px' }}>
              2. Data Quality Boundary
            </strong>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Only complete cases with finite, non-null, and non-negative elapsed/wait measurements are eligible for reduction calculations.
            </span>
          </div>

          <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 6, border: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: '0.8rem', color: '#0f172a', display: 'block', marginBottom: '2px' }}>
              3. Source Immutability
            </strong>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Simulation projects mathematical sensitivity in memory; original source events, timestamps, and persistent SQLite records remain 100% immutable.
            </span>
          </div>
        </div>
      </div>

      {/* Case Roster Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setFilterType('all')}
            style={{
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: 650,
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: filterType === 'all' ? '#0f172a' : '#ffffff',
              color: filterType === 'all' ? '#ffffff' : '#334155',
              cursor: 'pointer',
            }}
          >
            All Evaluated Cases ({cases.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('eligible')}
            style={{
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: 650,
              borderRadius: 6,
              border: '1px solid #bbf7d0',
              background: filterType === 'eligible' ? '#15803d' : '#ffffff',
              color: filterType === 'eligible' ? '#ffffff' : '#15803d',
              cursor: 'pointer',
            }}
          >
            Eligible Only ({eligibleTotal})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('excluded')}
            style={{
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: 650,
              borderRadius: 6,
              border: '1px solid #fde68a',
              background: filterType === 'excluded' ? '#b45309' : '#ffffff',
              color: filterType === 'excluded' ? '#ffffff' : '#b45309',
              cursor: 'pointer',
            }}
          >
            Excluded by Guard ({excludedTotal})
          </button>
        </div>

        <div>
          <input
            type="text"
            placeholder="Search Case ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
              minWidth: 200,
            }}
          />
        </div>
      </div>

      {/* Case Roster Table */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ maxHeight: 420, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '10px 14px' }}>Case ID</th>
                <th style={{ padding: '10px 14px' }}>Compliance Status</th>
                <th style={{ padding: '10px 14px' }}>Baseline Wait</th>
                <th style={{ padding: '10px 14px' }}>Projected Wait</th>
                <th style={{ padding: '10px 14px' }}>Wait Saved</th>
                <th style={{ padding: '10px 14px' }}>Baseline Elapsed</th>
                <th style={{ padding: '10px 14px' }}>Projected Elapsed</th>
                <th style={{ padding: '10px 14px' }}>Exclusion Reason / Evidence</th>
              </tr>
            </thead>
            <tbody>
              {filteredCases.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                    No cases match the selected filter criteria.
                  </td>
                </tr>
              ) : (
                filteredCases.slice(0, 150).map((c) => (
                  <tr key={c.caseId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px 14px', fontWeight: 650, color: '#0f172a' }}>
                      {c.caseId}
                    </td>
                    <td style={{ padding: '8px 14px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: c.eligible ? '#dcfce7' : '#fef3c7',
                          color: c.eligible ? '#15803d' : '#92400e',
                        }}
                      >
                        {c.eligible ? 'Eligible' : 'Excluded'}
                      </span>
                    </td>
                    <td style={{ padding: '8px 14px', color: '#475569' }}>
                      {formatMinutes(c.baselineWaitMin)}
                    </td>
                    <td style={{ padding: '8px 14px', color: '#0f172a', fontWeight: c.eligible ? 600 : 400 }}>
                      {formatMinutes(c.projectedWaitMin)}
                    </td>
                    <td style={{ padding: '8px 14px', color: c.waitSavedMin && c.waitSavedMin > 0 ? '#15803d' : '#64748b', fontWeight: 650 }}>
                      {c.waitSavedMin !== null && c.waitSavedMin > 0 ? `-${formatMinutes(c.waitSavedMin)}` : '0.0 min'}
                    </td>
                    <td style={{ padding: '8px 14px', color: '#475569' }}>
                      {formatMinutes(c.baselineElapsedMin)}
                    </td>
                    <td style={{ padding: '8px 14px', color: '#0f172a', fontWeight: c.eligible ? 600 : 400 }}>
                      {formatMinutes(c.projectedElapsedMin)}
                    </td>
                    <td style={{ padding: '8px 14px', fontSize: '0.75rem', color: c.reason ? '#b45309' : '#64748b' }}>
                      {c.reason ? (
                        <span>{c.reason}</span>
                      ) : c.evidenceIds && c.evidenceIds.length > 0 ? (
                        <span>Evidence: {c.evidenceIds.slice(0, 2).join(', ')}</span>
                      ) : (
                        <span style={{ color: '#15803d' }}>Conforming</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
