'use client';

import React from 'react';
import type { TransitionNode, TransitionEdge } from '@/intelligence/discovery';

interface GraphTableFallbackProps {
  nodes: TransitionNode[];
  edges: TransitionEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
}

export function GraphTableFallback({
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
}: GraphTableFallbackProps) {
  return (
    <div className="discovery-table-fallback" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem' }}>
          Activity Nodes ({nodes.length})
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}
            aria-label="Process Graph Nodes"
          >
            <thead>
              <tr style={{ borderBottom: '2px solid #e5e7eb', background: '#f9fafb' }}>
                <th style={{ padding: '8px 12px' }}>Activity</th>
                <th style={{ padding: '8px 12px' }}>Role</th>
                <th style={{ padding: '8px 12px' }}>Cases</th>
                <th style={{ padding: '8px 12px' }}>Occurrences</th>
                <th style={{ padding: '8px 12px' }}>SOP Status</th>
                <th style={{ padding: '8px 12px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                return (
                  <tr
                    key={node.id}
                    style={{
                      borderBottom: '1px solid #e5e7eb',
                      background: isSelected ? '#eff6ff' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '8px 12px', fontWeight: 500 }}>{node.activity}</td>
                    <td style={{ padding: '8px 12px' }}>
                      {node.isStart && <span style={{ color: '#059669', marginRight: 4 }}>[Start]</span>}
                      {node.isEnd && <span style={{ color: '#dc2626' }}>[End]</span>}
                      {!node.isStart && !node.isEnd && 'Intermediate'}
                    </td>
                    <td style={{ padding: '8px 12px' }}>{node.caseCount}</td>
                    <td style={{ padding: '8px 12px' }}>{node.totalOccurrences}</td>
                    <td style={{ padding: '8px 12px' }}>
                      {node.inSop ? (
                        <span style={{ color: '#0284c7' }}>
                          In SOP {node.sopRequired ? '(Required)' : ''}
                        </span>
                      ) : (
                        <span style={{ color: '#d97706' }}>Non-SOP</span>
                      )}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <button
                        type="button"
                        onClick={() => onSelectNode(isSelected ? null : node.id)}
                        style={{
                          padding: '4px 8px',
                          fontSize: '0.75rem',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                          background: isSelected ? '#3b82f6' : '#fff',
                          color: isSelected ? '#fff' : '#0f172a',
                          cursor: 'pointer',
                        }}
                      >
                        {isSelected ? 'Deselect' : 'Select'}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {nodes.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '12px', textAlign: 'center', color: '#64748b' }}>
                    No activity nodes discovered.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem' }}>
          Transitions / Edges ({edges.length})
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}
            aria-label="Process Graph Transitions"
          >
            <thead>
              <tr style={{ borderBottom: '2px solid #e5e7eb', background: '#f9fafb' }}>
                <th style={{ padding: '8px 12px' }}>Source</th>
                <th style={{ padding: '8px 12px' }}>Target</th>
                <th style={{ padding: '8px 12px' }}>Distinct Cases</th>
                <th style={{ padding: '8px 12px' }}>Traversals</th>
                <th style={{ padding: '8px 12px' }}>Type</th>
                <th style={{ padding: '8px 12px' }}>SOP Status</th>
                <th style={{ padding: '8px 12px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {edges.map((edge) => {
                const isSelected = selectedEdgeId === edge.id;
                return (
                  <tr
                    key={edge.id}
                    style={{
                      borderBottom: '1px solid #e5e7eb',
                      background: isSelected ? '#eff6ff' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '8px 12px' }}>{edge.source}</td>
                    <td style={{ padding: '8px 12px' }}>{edge.target}</td>
                    <td style={{ padding: '8px 12px' }}>{edge.caseCount}</td>
                    <td style={{ padding: '8px 12px' }}>{edge.traversalCount}</td>
                    <td style={{ padding: '8px 12px' }}>
                      {edge.isSelfLoop ? (
                        <span style={{ color: '#d97706', fontWeight: 500 }}>Loop</span>
                      ) : (
                        'Forward'
                      )}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      {edge.inSop ? (
                        <span style={{ color: '#0284c7' }}>SOP Transition</span>
                      ) : (
                        <span style={{ color: '#d97706' }}>Deviation</span>
                      )}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <button
                        type="button"
                        onClick={() => onSelectEdge(isSelected ? null : edge.id)}
                        style={{
                          padding: '4px 8px',
                          fontSize: '0.75rem',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                          background: isSelected ? '#3b82f6' : '#fff',
                          color: isSelected ? '#fff' : '#0f172a',
                          cursor: 'pointer',
                        }}
                      >
                        {isSelected ? 'Deselect' : 'Select'}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {edges.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: '12px', textAlign: 'center', color: '#64748b' }}>
                    No transitions discovered.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
