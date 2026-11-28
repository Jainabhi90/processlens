'use client';

import React, { useState } from 'react';
import type {
  PredictiveRiskAssessment,
  PredictiveRiskLevel,
  ControlComplianceRisk,
} from '@/intelligence/prediction';

interface RiskWarningsPanelProps {
  assessments: PredictiveRiskAssessment[];
  asOfMs?: number | null;
  datasetLabel?: string;
}

const RISK_BADGE_CONFIG: Record<
  PredictiveRiskLevel,
  { label: string; bg: string; color: string; border: string }
> = {
  critical: {
    label: 'CRITICAL RISK',
    bg: '#fef2f2',
    color: '#991b1b',
    border: '#fca5a5',
  },
  high: {
    label: 'HIGH RISK',
    bg: '#fff7ed',
    color: '#c2410c',
    border: '#fdba74',
  },
  moderate: {
    label: 'MODERATE RISK',
    bg: '#fefce8',
    color: '#854d0e',
    border: '#fde047',
  },
  low: {
    label: 'LOW RISK',
    bg: '#f0fdf4',
    color: '#166534',
    border: '#bbf7d0',
  },
  insufficient_evidence: {
    label: 'INSUFFICIENT SAMPLE',
    bg: '#f8fafc',
    color: '#64748b',
    border: '#cbd5e1',
  },
};

const CONTROL_STATUS_LABELS: Record<ControlComplianceRisk, { label: string; color: string }> = {
  confirmed_violation: { label: 'Confirmed Violation', color: '#b91c1c' },
  pending_control: { label: 'Pending Control Check', color: '#d97706' },
  none: { label: 'No Control Breach', color: '#059669' },
  unknown: { label: 'Unknown', color: '#64748b' },
};

function formatMsToMinutes(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'Unknown';
  const minutes = ms / (60 * 1000);
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(minutes)} min`;
}

export function RiskWarningsPanel({
  assessments,
  asOfMs,
  datasetLabel,
}: RiskWarningsPanelProps) {
  const [selectedRiskLevel, setSelectedRiskLevel] = useState<PredictiveRiskLevel | 'all'>('all');
  const [expandedCaseIds, setExpandedCaseIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (caseId: string) => {
    setExpandedCaseIds((prev) => ({ ...prev, [caseId]: !prev[caseId] }));
  };

  const criticalCount = assessments.filter((a) => a.riskLevel === 'critical').length;
  const highCount = assessments.filter((a) => a.riskLevel === 'high').length;
  const moderateCount = assessments.filter((a) => a.riskLevel === 'moderate').length;
  const controlRiskCount = assessments.filter(
    (a) => a.controlRisk.status === 'confirmed_violation' || a.controlRisk.missingMandatoryActivities.length > 0
  ).length;

  const filteredAssessments = assessments.filter((a) => {
    if (selectedRiskLevel !== 'all' && a.riskLevel !== selectedRiskLevel) return false;
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* KPI Metric Summary Tiles */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Cases Assessed
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.25rem' }}>
            {assessments.length}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            {datasetLabel ? `Dataset: ${datasetLabel}` : 'Active / Historical cases'}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Critical / High Risk
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#dc2626', marginTop: '0.25rem' }}>
            {criticalCount + highCount}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            {criticalCount} critical, {highCount} high
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Moderate Watchlist
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#d97706', marginTop: '0.25rem' }}>
            {moderateCount}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            Trending above median thresholds
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
            Control Violations / Gaps
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#7c3aed', marginTop: '0.25rem' }}>
            {controlRiskCount}
          </div>
          <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.25rem' }}>
            Missing mandatory checkpoints
          </div>
        </div>
      </div>

      {/* Mandatory Non-Causal Guidance Alert */}
      <div
        role="region"
        aria-label="Predictive risk limitation statement"
        style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderLeft: '4px solid #ea580c',
          borderRadius: 6,
          padding: '1rem',
          fontSize: '0.9rem',
          color: '#334155',
          lineHeight: 1.5,
        }}
      >
        <strong>Predictive Risk Notice (Chapter 26):</strong> Risk estimates reflect empirical statistical distributions of historical cohort durations up to the evaluated timestamp. They do not imply negligence, individual fault, or inevitable failure. Predictions are strictly observational and intended for proactive queue mitigation.
      </div>

      {/* Main List Container */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Predictive Risk Warnings ({filteredAssessments.length})
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Early-warning threshold detections based on historical cohort p90 duration benchmarks.{asOfMs ? ` (Evaluated as of: ${formatMsToMinutes(asOfMs)})` : ''}
            </p>
          </div>

          {/* Risk Level Filter */}
          <select
            aria-label="Filter by risk level"
            value={selectedRiskLevel}
            onChange={(e) => setSelectedRiskLevel(e.target.value as PredictiveRiskLevel | 'all')}
            style={{
              padding: '6px 12px',
              fontSize: '0.85rem',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#1e293b',
            }}
          >
            <option value="all">All Risk Levels</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
            <option value="insufficient_evidence">Insufficient Evidence</option>
          </select>
        </div>

        {filteredAssessments.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: 6 }}>
            No cases match the selected risk criteria.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {filteredAssessments.map((item) => {
              const badge = RISK_BADGE_CONFIG[item.riskLevel];
              const isExpanded = !!expandedCaseIds[item.caseId];
              const controlLabel = CONTROL_STATUS_LABELS[item.controlRisk.status];

              return (
                <div
                  key={item.caseId}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                    padding: '1.25rem',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                  }}
                >
                  {/* Card Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`,
                        }}
                      >
                        {badge.label}
                      </span>
                      <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                        Case {item.caseId}
                      </h4>
                      <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                        State: <strong style={{ textTransform: 'capitalize', color: '#0f172a' }}>{item.caseState}</strong>
                      </span>
                      {item.currentActivity && (
                        <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                          Activity: <strong style={{ color: '#0f172a' }}>{item.currentActivity}</strong>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(item.caseId)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        fontWeight: 500,
                      }}
                    >
                      {isExpanded ? 'Hide Details' : 'View Details'}
                    </button>
                  </div>

                  {/* Warning Basis */}
                  <div style={{ fontSize: '0.9rem', color: '#1e293b', lineHeight: 1.5 }}>
                    <strong>Risk Basis:</strong> {item.basis}
                  </div>

                  {/* Metrics Comparison Grid */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                      gap: '0.5rem',
                      background: '#f8fafc',
                      padding: '0.75rem',
                      borderRadius: 6,
                      fontSize: '0.85rem',
                    }}
                  >
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Observed Wait</div>
                      <div style={{ fontWeight: 600, color: '#b91c1c' }}>{formatMsToMinutes(item.observedWaitMs)}</div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Cohort p90 Wait</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatMsToMinutes(item.thresholds.p90WaitMs)}</div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Observed Elapsed</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatMsToMinutes(item.observedElapsedMs)}</div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Cohort p90 Elapsed</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{formatMsToMinutes(item.thresholds.p90ElapsedMs)}</div>
                    </div>
                    <div>
                      <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Cohort Size (n)</div>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>
                        {item.cohort.sampleSize} ({item.cohort.matchingStrategy})
                      </div>
                    </div>
                  </div>

                  {/* Control Risk Callout */}
                  {item.controlRisk.status !== 'none' && (
                    <div
                      style={{
                        fontSize: '0.85rem',
                        color: '#991b1b',
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        padding: '0.5rem 0.75rem',
                        borderRadius: 4,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>
                        Control Compliance Alert: {controlLabel.label}
                      </div>
                      <div>{item.controlRisk.details}</div>
                      {item.controlRisk.missingMandatoryActivities.length > 0 && (
                        <div style={{ fontSize: '0.8rem' }}>
                          Missing Checkpoints: {item.controlRisk.missingMandatoryActivities.join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expanded Evidence & Limitations */}
                  {isExpanded && (
                    <div style={{ marginTop: '0.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        <strong>Matched Cohort Criteria:</strong>{' '}
                        Activity: {item.cohort.matchingCriteria.activity ?? 'Any'} | Priority: {item.cohort.matchingCriteria.priority ?? 'Any'} | Complexity: {item.cohort.matchingCriteria.complexity ?? 'Any'}
                      </div>

                      {item.evidenceIds.length > 0 && (
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          <strong>Evidence Event IDs ({item.evidenceIds.length}):</strong>{' '}
                          <span style={{ fontFamily: 'monospace' }}>
                            {item.evidenceIds.slice(0, 10).join(', ')}
                            {item.evidenceIds.length > 10 ? ` ...+${item.evidenceIds.length - 10} more` : ''}
                          </span>
                        </div>
                      )}

                      {item.limitations.length > 0 && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b', background: '#f8fafc', padding: '6px 10px', borderRadius: 4 }}>
                          <strong>Statistical Limitations:</strong>
                          <ul style={{ margin: '4px 0 0 0', paddingLeft: '1.25rem' }}>
                            {item.limitations.map((lim, lIdx) => (
                              <li key={lIdx}>{lim}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
