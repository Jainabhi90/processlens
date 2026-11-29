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

  const hasCitations = (evidence.citations && evidence.citations.length > 0) ||
    (evidence.caseIds && evidence.caseIds.length > 0) ||
    (evidence.ruleIds && evidence.ruleIds.length > 0);

  const hasLimitations = evidence.limitations && evidence.limitations.length > 0;
  const hasRecommendation = Boolean(evidence.recommendation);

  if (!hasCitations && !hasLimitations && !hasRecommendation) {
    return null;
  }

  return (
    <div
      style={{
        marginTop: '12px',
        padding: '12px',
        backgroundColor: '#f8fafc',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        fontSize: '0.85rem',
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#475569"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
          <span style={{ fontWeight: 650, color: '#334155' }}>
            Evidence & Verified Citations
          </span>
          <span
            style={{
              padding: '1px 6px',
              fontSize: '0.75rem',
              backgroundColor: '#e2e8f0',
              borderRadius: '10px',
              color: '#475569',
              fontWeight: 600,
            }}
          >
            {evidence.caseIds?.length || 0} cases cited
          </span>
        </div>

        <button
          type="button"
          aria-label={expanded ? 'Collapse evidence' : 'Expand evidence'}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            color: '#64748b',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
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
        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* Case IDs */}
          {evidence.caseIds && evidence.caseIds.length > 0 && (
            <div>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>
                CITED CASE RECORDS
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
                      padding: '2px 8px',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                      borderRadius: '4px',
                      fontSize: '0.775rem',
                      fontWeight: 600,
                      textDecoration: 'none',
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
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>
                GOVERNANCE & SOP RULES
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {evidence.ruleIds.map((rid) => (
                  <Link
                    key={rid}
                    href="/compliance"
                    style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      border: '1px solid #fde68a',
                      borderRadius: '4px',
                      fontSize: '0.775rem',
                      fontWeight: 600,
                      textDecoration: 'none',
                    }}
                  >
                    Rule: {rid}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Recommendation */}
          {evidence.recommendation && (
            <div
              style={{
                padding: '8px 10px',
                backgroundColor: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '6px',
                color: '#166534',
                fontSize: '0.8rem',
              }}
            >
              <strong>Actionable Recommendation:</strong> {evidence.recommendation}
            </div>
          )}

          {/* Limitations */}
          {evidence.limitations && evidence.limitations.length > 0 && (
            <div
              style={{
                padding: '8px 10px',
                backgroundColor: '#fffbeb',
                border: '1px solid #fef3c7',
                borderRadius: '6px',
                color: '#854d0e',
                fontSize: '0.775rem',
              }}
            >
              <strong>Data Quality & Limitations:</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: '16px' }}>
                {evidence.limitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
