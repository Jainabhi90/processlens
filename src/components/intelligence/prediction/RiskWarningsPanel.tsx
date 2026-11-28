'use client';

import React, { useState, useMemo } from 'react';
import type { Risk, RiskResponse } from '@/contracts/handoff';

export interface RiskViewModel {
  caseId: string;
  asOfMs: number;
  state: 'waiting' | 'processing' | 'unknown';
  activity: string | null;
  level: 'normal' | 'watch' | 'high' | 'unknown';
  elapsedMin: number | null;
  p75: number | null;
  p90: number | null;
  sampleSize: number;
  cohort: string;
  historicalCaseIds: string[];
  eventIds: string[];
  limitations: string[];
}

export interface RiskWarningsPanelProps {
  risks?: Risk[] | RiskResponse | null;
  asOfMs?: number | null;
  datasetLabel?: string;
  limitations?: string[];
}

const LEVEL_BADGE_CONFIG: Record<
  RiskViewModel['level'],
  { label: string; bg: string; color: string; border: string }
> = {
  high: {
    label: 'HIGH DELAY RISK',
    bg: '#fef2f2',
    color: '#991b1b',
    border: '#fca5a5',
  },
  watch: {
    label: 'WATCHLIST',
    bg: '#fffbeb',
    color: '#92400e',
    border: '#fcd34d',
  },
  normal: {
    label: 'NORMAL',
    bg: '#f0fdf4',
    color: '#166534',
    border: '#bbf7d0',
  },
  unknown: {
    label: 'UNKNOWN',
    bg: '#f8fafc',
    color: '#64748b',
    border: '#cbd5e1',
  },
};

/**
 * Normalizes input from either a canonical RiskResponse envelope,
 * a raw Risk array, or internal objects without crashing on missing fields.
 */
export function toRiskViewModel(item: unknown): RiskViewModel {
  if (!item || typeof item !== 'object') {
    return {
      caseId: 'unknown',
      asOfMs: 0,
      state: 'unknown',
      activity: null,
      level: 'unknown',
      elapsedMin: null,
      p75: null,
      p90: null,
      sampleSize: 0,
      cohort: 'unknown',
      historicalCaseIds: [],
      eventIds: [],
      limitations: [],
    };
  }

  const record = item as Record<string, unknown>;

  // Level mapping: canonical 'normal' | 'watch' | 'high' | 'unknown'
  let level: RiskViewModel['level'] = 'unknown';
  if (record.level === 'high' || record.riskLevel === 'critical' || record.riskLevel === 'high') {
    level = 'high';
  } else if (record.level === 'watch' || record.riskLevel === 'moderate') {
    level = 'watch';
  } else if (record.level === 'normal' || record.riskLevel === 'low') {
    level = 'normal';
  }

  const rawState = record.state ?? record.currentState;
  const state: RiskViewModel['state'] =
    rawState === 'waiting' || rawState === 'processing' || rawState === 'unknown'
      ? rawState
      : 'unknown';

  return {
    caseId: String(record.caseId ?? record.id ?? 'unknown'),
    asOfMs: typeof record.asOfMs === 'number' ? record.asOfMs : 0,
    state,
    activity: typeof record.activity === 'string' ? record.activity : null,
    level,
    elapsedMin: typeof record.elapsedMin === 'number' ? record.elapsedMin : null,
    p75: typeof record.p75 === 'number' ? record.p75 : null,
    p90: typeof record.p90 === 'number' ? record.p90 : null,
    sampleSize: typeof record.sampleSize === 'number' ? record.sampleSize : 0,
    cohort: String(record.cohort ?? 'standard'),
    historicalCaseIds: Array.isArray(record.historicalCaseIds) ? (record.historicalCaseIds as string[]) : [],
    eventIds: Array.isArray(record.eventIds) ? (record.eventIds as string[]) : [],
    limitations: Array.isArray(record.limitations) ? (record.limitations as string[]) : [],
  };
}

export function RiskWarningsPanel({
  risks,
  asOfMs,
  datasetLabel,
  limitations: propLimitations,
}: RiskWarningsPanelProps) {
  const [selectedLevel, setSelectedLevel] = useState<RiskViewModel['level'] | 'all'>('all');
  const [expandedCaseIds, setExpandedCaseIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (caseId: string) => {
    setExpandedCaseIds((prev) => ({ ...prev, [caseId]: !prev[caseId] }));
  };

  const { items, envelopeLimitations } = useMemo(() => {
    if (!risks) return { items: [], envelopeLimitations: [] };
    if (Array.isArray(risks)) {
      return { items: risks.map(toRiskViewModel), envelopeLimitations: [] };
    }
    // Envelope object: { risks, limitations, asOfMs }
    const rawList = Array.isArray(risks.risks) ? risks.risks : [];
    const lims = Array.isArray(risks.limitations) ? risks.limitations : [];
    return {
      items: rawList.map(toRiskViewModel),
      envelopeLimitations: lims,
    };
  }, [risks]);

  const allLimitations = propLimitations ?? envelopeLimitations;

  const highCount = items.filter((i) => i.level === 'high').length;
  const watchCount = items.filter((i) => i.level === 'watch').length;
  const normalCount = items.filter((i) => i.level === 'normal').length;
  const unknownCount = items.filter((i) => i.level === 'unknown').length;

  const filteredItems = items.filter((i) => {
    if (selectedLevel !== 'all' && i.level !== selectedLevel) return false;
    return true;
  });

  const formatTs = (ms: number | null | undefined) => {
    if (!ms || !Number.isFinite(ms)) return 'Current as-of';
    return new Date(ms).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header Overview */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Evidence-Backed Predictive Risk Warnings
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Empirical percentile comparisons (P75 / P90 thresholds) against historical completed cohorts.
            {asOfMs ? ` As-of cutoff: ${formatTs(asOfMs)} (Asia/Kolkata).` : ''}
          </p>
        </div>
        {datasetLabel && (
          <span style={{ fontSize: '0.8rem', color: '#475569', background: '#f1f5f9', padding: '4px 10px', borderRadius: 6 }}>
            {datasetLabel}
          </span>
        )}
      </div>

      {/* KPI Summary Tiles */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Evaluated
          </span>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
            {items.length}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Active process cases</span>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <span style={{ fontSize: '0.75rem', color: '#991b1b', fontWeight: 600, textTransform: 'uppercase' }}>
            Elevated Risk (P90+)
          </span>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#dc2626', marginTop: '2px' }}>
            {highCount}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Exceeds cohort P90 duration</span>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <span style={{ fontSize: '0.75rem', color: '#92400e', fontWeight: 600, textTransform: 'uppercase' }}>
            Watchlist (P75-P90)
          </span>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#d97706', marginTop: '2px' }}>
            {watchCount}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Approaching upper quartile</span>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <span style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 600, textTransform: 'uppercase' }}>
            Within Normal Bounds
          </span>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#16a34a', marginTop: '2px' }}>
            {normalCount}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>At or below P75 threshold</span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginRight: '4px' }}>
          Filter Severity:
        </span>
        {(['all', 'high', 'watch', 'normal', 'unknown'] as const).map((lvl) => {
          const count =
            lvl === 'all'
              ? items.length
              : lvl === 'high'
                ? highCount
                : lvl === 'watch'
                  ? watchCount
                  : lvl === 'normal'
                    ? normalCount
                    : unknownCount;
          return (
            <button
              key={lvl}
              type="button"
              onClick={() => setSelectedLevel(lvl)}
              style={{
                padding: '4px 10px',
                fontSize: '0.8rem',
                fontWeight: 600,
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: selectedLevel === lvl ? '#0f172a' : '#ffffff',
                color: selectedLevel === lvl ? '#ffffff' : '#334155',
                cursor: 'pointer',
              }}
            >
              {lvl.toUpperCase()} ({count})
            </button>
          );
        })}
      </div>

      {/* Observational Notice Banner */}
      <div
        role="note"
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.75rem 1rem',
          fontSize: '0.8rem',
          color: '#475569',
        }}
      >
        <strong>Chapter 26 Observational Notice:</strong> Predictive risk calculations compare currently observed
        in-flight elapsed duration against historical cohort duration distributions. They represent statistical
        correlation from empirical records, not guarantees or causal proofs.
      </div>

      {/* Risk Table */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ padding: '0.75rem 1rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Risk Warnings Roster ({filteredItems.length} Cases)
          </h3>
        </div>

        {filteredItems.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>
            No cases match the selected risk criteria.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '8px 12px' }}>Case ID</th>
                  <th style={{ padding: '8px 12px' }}>Risk Level</th>
                  <th style={{ padding: '8px 12px' }}>State / Activity</th>
                  <th style={{ padding: '8px 12px' }}>Observed Elapsed</th>
                  <th style={{ padding: '8px 12px' }}>Cohort Benchmarks (P75 / P90)</th>
                  <th style={{ padding: '8px 12px' }}>Sample Size</th>
                  <th style={{ padding: '8px 12px' }}>Evidence</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const badge = LEVEL_BADGE_CONFIG[item.level];
                  const isExpanded = Boolean(expandedCaseIds[item.caseId]);

                  return (
                    <React.Fragment key={item.caseId}>
                      <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 600 }}>{item.caseId}</td>
                        <td style={{ padding: '8px 12px' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 4,
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                            }}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td style={{ padding: '8px 12px' }}>
                          <span style={{ fontWeight: 500, color: '#0f172a' }}>
                            {item.activity ?? 'No active activity'}
                          </span>{' '}
                          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>({item.state})</span>
                        </td>
                        <td style={{ padding: '8px 12px', fontWeight: item.level === 'high' ? 700 : 400, color: item.level === 'high' ? '#dc2626' : '#0f172a' }}>
                          {item.elapsedMin !== null ? `${item.elapsedMin} min` : 'N/A'}
                        </td>
                        <td style={{ padding: '8px 12px', color: '#475569' }}>
                          {item.p75 !== null && item.p90 !== null
                            ? `${item.p75} min / ${item.p90} min`
                            : 'N/A'}
                        </td>
                        <td style={{ padding: '8px 12px', color: '#64748b' }}>
                          {item.sampleSize > 0 ? `${item.sampleSize} cases` : 'Insufficient'}
                        </td>
                        <td style={{ padding: '8px 12px' }}>
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.caseId)}
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.75rem',
                              borderRadius: 4,
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              cursor: 'pointer',
                            }}
                          >
                            {isExpanded ? 'Hide Details' : 'View Evidence'}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                          <td colSpan={7} style={{ padding: '10px 14px', fontSize: '0.8rem', color: '#334155' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                              <div>
                                <strong>Cohort Definition:</strong> {item.cohort}
                              </div>
                              {item.eventIds.length > 0 && (
                                <div>
                                  <strong>Observed Event IDs:</strong> {item.eventIds.join(', ')}
                                </div>
                              )}
                              {item.historicalCaseIds.length > 0 && (
                                <div>
                                  <strong>Historical Comparison Cohort IDs ({item.historicalCaseIds.length} sample):</strong>{' '}
                                  {item.historicalCaseIds.slice(0, 10).join(', ')}
                                  {item.historicalCaseIds.length > 10 ? '...' : ''}
                                </div>
                              )}
                              {item.limitations.length > 0 && (
                                <div>
                                  <strong>Limitations & Caveats:</strong>
                                  <ul style={{ margin: '4px 0 0', paddingLeft: '1.25rem' }}>
                                    {item.limitations.map((lim, idx) => (
                                      <li key={idx}>{lim}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Global Dataset Limitations */}
      {allLimitations && allLimitations.length > 0 && (
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <h4 style={{ fontSize: '0.85rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#0f172a' }}>
            Risk Engine Observational Limitations
          </h4>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8rem', color: '#64748b' }}>
            {allLimitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
