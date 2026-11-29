'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { CopilotEvidence } from '@/server/copilot/types';

export interface EvidenceCitationsProps {
  evidence?: CopilotEvidence;
}

export function EvidenceCitations({ evidence }: EvidenceCitationsProps) {
  const [expanded, setExpanded] = useState(false);

  if (!evidence) return null;

  const caseCount = evidence.caseIds?.length || 0;
  const ruleCount = evidence.ruleIds?.length || 0;
  const citationCount = evidence.citations?.length || 0;
  const hasLimitations = evidence.limitations && evidence.limitations.length > 0;
  const hasRecommendation = Boolean(evidence.recommendation);

  if (caseCount === 0 && ruleCount === 0 && citationCount === 0 && !hasLimitations && !hasRecommendation) {
    return null;
  }

  return (
    <div
      style={{
        marginTop: '14px',
        padding: '12px 14px',
        backgroundColor: '#ffffff',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        fontSize: '0.85rem',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          userSelect: 'none',
        }}
        onClick={() => setExpanded(!expanded)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '1rem' }}>🔍</span>
          <span style={{ fontWeight: 650, color: '#0f172a', fontSize: '0.85rem' }}>
            Verified Evidence & Telemetry Citations
          </span>
          <span
            style={{
              padding: '2px 8px',
              fontSize: '0.725rem',
              backgroundColor: '#eff6ff',
              borderRadius: '12px',
              color: '#1d4ed8',
              fontWeight: 650,
              border: '1px solid #dbeafe',
            }}
          >
            {caseCount} case{caseCount === 1 ? '' : 's'} cited
          </span>
          {evidence.dataQuality && (
            <span
              style={{
                padding: '2px 8px',
                fontSize: '0.725rem',
                backgroundColor: evidence.dataQuality === 'complete' ? '#f0fdf4' : '#fffbeb',
                borderRadius: '12px',
                color: evidence.dataQuality === 'complete' ? '#166534' : '#92400e',
                fontWeight: 650,
                border: `1px solid ${evidence.dataQuality === 'complete' ? '#bbf7d0' : '#fde68a'}`,
              }}
            >
              {evidence.dataQuality.toUpperCase()}
            </span>
          )}
        </div>

        <button
          type="button"
          aria-label={expanded ? 'Collapse evidence drawer' : 'Expand evidence drawer'}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            color: '#64748b',
            display: 'flex',
            alignItems: 'center',
            fontSize: '0.8rem',
            fontWeight: 500,
            gap: '4px',
          }}
        >
          <span>{expanded ? 'Hide Details' : 'Inspect Evidence'}</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.15s ease',
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>

      {expanded && (
        <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
          {/* Case IDs */}
          {evidence.caseIds && evidence.caseIds.length > 0 && (
            <div>
              <span style={{ fontSize: '0.725rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                EXEMPLAR CASE RECORDS (CLICK TO INSPECT TRACE)
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {evidence.caseIds.map((cid) => (
                  <Link
                    key={cid}
                    href={`/cases/${encodeURIComponent(cid)}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 9px',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                      borderRadius: '6px',
                      fontSize: '0.775rem',
                      fontWeight: 650,
                      textDecoration: 'none',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#dbeafe';
                      e.currentTarget.style.borderColor = '#93c5fd';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#eff6ff';
                      e.currentTarget.style.borderColor = '#bfdbfe';
                    }}
                  >
                    <span>#{cid}</span>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                      <polyline points="15 3 21 3 21 9" />
                      <line x1="10" y1="14" x2="21" y2="3" />
                    </svg>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Rule IDs */}
          {evidence.ruleIds && evidence.ruleIds.length > 0 && (
            <div>
              <span style={{ fontSize: '0.725rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                GOVERNANCE & SOP RULES (AUDIT BENCHMARK)
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {evidence.ruleIds.map((rid) => (
                  <Link
                    key={rid}
                    href="/compliance"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 9px',
                      backgroundColor: '#fffbeb',
                      color: '#92400e',
                      border: '1px solid #fde68a',
                      borderRadius: '6px',
                      fontSize: '0.775rem',
                      fontWeight: 650,
                      textDecoration: 'none',
                    }}
                  >
                    <span>🛡️</span>
                    <span>Rule: {rid}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Actionable Recommendation */}
          {evidence.recommendation && (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '10px 12px',
                backgroundColor: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '6px',
                color: '#166534',
                fontSize: '0.825rem',
                lineHeight: 1.45,
              }}
            >
              <span style={{ fontSize: '1rem', lineHeight: 1 }}>✅</span>
              <div>
                <strong style={{ display: 'block', marginBottom: '2px', color: '#14532d' }}>
                  Actionable Recommendation
                </strong>
                <span>{evidence.recommendation}</span>
              </div>
            </div>
          )}

          {/* Limitations & Analytical Caveats */}
          {evidence.limitations && evidence.limitations.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '10px 12px',
                backgroundColor: '#fffbeb',
                border: '1px solid #fed7aa',
                borderRadius: '6px',
                color: '#9a3412',
                fontSize: '0.8rem',
                lineHeight: 1.4,
              }}
            >
              <span style={{ fontSize: '1rem', lineHeight: 1 }}>⚠️</span>
              <div>
                <strong style={{ display: 'block', marginBottom: '2px', color: '#7c2d12' }}>
                  Analytical Caveats & Data Boundaries
                </strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: '16px' }}>
                  {evidence.limitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
