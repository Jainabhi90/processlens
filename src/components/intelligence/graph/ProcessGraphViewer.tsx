'use client';

import React, { useState } from 'react';
import type { ProcessVariant, ProcessGraph } from '@/intelligence/discovery';
import type { SOPStep } from '@/contracts';
import { InteractiveGraphCanvas } from './InteractiveGraphCanvas';
import { GraphTableFallback } from './GraphTableFallback';

export interface ProcessGraphViewerProps {
  graph: ProcessGraph;
  variants: ProcessVariant[];
  sopSteps?: SOPStep[];
  onSelectCohort?: (caseIds: string[]) => void;
}

export function ProcessGraphViewer({
  graph,
  variants,
  sopSteps = [],
  onSelectCohort,
}: ProcessGraphViewerProps) {
  const [viewMode, setViewMode] = useState<'graph' | 'table'>('graph');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedVariantKey, setSelectedVariantKey] = useState<string | null>(null);

  const selectedNode = selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) : null;
  const selectedEdge = selectedEdgeId ? graph.edges.find((e) => e.id === selectedEdgeId) : null;
  const selectedVariant = selectedVariantKey ? variants.find((v) => v.key === selectedVariantKey) : null;

  const handleSelectNode = (id: string | null) => {
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    if (id) {
      const node = graph.nodes.find((n) => n.id === id);
      if (node && onSelectCohort) onSelectCohort(node.caseIds);
    }
  };

  const handleSelectEdge = (id: string | null) => {
    setSelectedEdgeId(id);
    setSelectedNodeId(null);
    if (id) {
      const edge = graph.edges.find((e) => e.id === id);
      if (edge && onSelectCohort) onSelectCohort(edge.caseIds);
    }
  };

  const handleSelectVariant = (key: string | null) => {
    setSelectedVariantKey(key);
    if (key) {
      const variant = variants.find((v) => v.key === key);
      if (variant && onSelectCohort) onSelectCohort(variant.caseIds);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        padding: '1rem',
        background: '#ffffff',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
      }}
    >
      {/* Header & Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
            Process Discovery & Flow Graph
          </h2>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', color: '#64748b' }}>
            Discovered {graph.nodes.length} activities, {graph.edges.length} transitions across {graph.totalCases} cases ({variants.length} path variants). SOP rules: {sopSteps.length}.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setViewMode('graph')}
            style={{
              padding: '6px 12px',
              fontSize: '0.875rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: viewMode === 'graph' ? '#0f172a' : '#ffffff',
              color: viewMode === 'graph' ? '#ffffff' : '#0f172a',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            Visual Graph
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            style={{
              padding: '6px 12px',
              fontSize: '0.875rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: viewMode === 'table' ? '#0f172a' : '#ffffff',
              color: viewMode === 'table' ? '#ffffff' : '#0f172a',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            Accessible Table
          </button>
        </div>
      </div>

      {/* Main View Area: Visual Canvas or Accessible Fallback */}
      <div>
        {viewMode === 'graph' ? (
          <InteractiveGraphCanvas
            nodes={graph.nodes}
            activityOrder={variants[0]?.path}
            edges={graph.edges}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={handleSelectNode}
            onSelectEdge={handleSelectEdge}
          />
        ) : (
          <GraphTableFallback
            nodes={graph.nodes}
            edges={graph.edges}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={handleSelectNode}
            onSelectEdge={handleSelectEdge}
          />
        )}
      </div>

      {/* Selection Details Panel */}
      {(selectedNode || selectedEdge || selectedVariant) && (
        <div
          style={{
            padding: '1rem',
            background: '#f8fafc',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
              Selection Detail: {selectedNode ? `Activity "${selectedNode.activity}"` : selectedEdge ? `Transition "${selectedEdge.source} → ${selectedEdge.target}"` : 'Variant'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
                setSelectedVariantKey(null);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#64748b',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >
              Clear
            </button>
          </div>

          {selectedNode && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.875rem' }}>
              <p style={{ margin: '2px 0' }}>
                <strong>Role:</strong> {selectedNode.isStart ? 'Start ' : ''}{selectedNode.isEnd ? 'End ' : ''}{!selectedNode.isStart && !selectedNode.isEnd ? 'Intermediate' : ''}
              </p>
              <p style={{ margin: '2px 0' }}>
                <strong>Cases Visiting:</strong> {selectedNode.caseCount} ({selectedNode.totalOccurrences} total occurrences)
              </p>
              <p style={{ margin: '2px 0' }}>
                <strong>SOP Status:</strong> {selectedNode.inSop ? `Standard Step ${selectedNode.sopRequired ? '(Mandatory/Required)' : ''}` : 'Observed Step not in SOP'}
              </p>
              <p style={{ margin: '4px 0', wordBreak: 'break-all' }}>
                <strong>Associated Case IDs:</strong> {selectedNode.caseIds.join(', ')}
              </p>
            </div>
          )}

          {selectedEdge && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.875rem' }}>
              <p style={{ margin: '2px 0' }}>
                <strong>Transition Type:</strong> {selectedEdge.isSelfLoop ? 'Self-Loop / Rework' : 'Forward Step'}
              </p>
              <p style={{ margin: '2px 0' }}>
                <strong>Traversals:</strong> {selectedEdge.traversalCount} traversals across {selectedEdge.caseCount} distinct cases
              </p>
              <p style={{ margin: '2px 0' }}>
                <strong>SOP Status:</strong> {selectedEdge.inSop ? 'Permitted SOP Transition' : 'Observed Unofficial / Deviating Transition'}
              </p>
              <p style={{ margin: '4px 0', wordBreak: 'break-all' }}>
                <strong>Associated Case IDs:</strong> {selectedEdge.caseIds.join(', ')}
              </p>
            </div>
          )}

          {selectedVariant && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.875rem' }}>
              <p style={{ margin: '2px 0' }}>
                <strong>Path:</strong> {selectedVariant.path.join(' → ')}
              </p>
              <p style={{ margin: '2px 0' }}>
                <strong>Frequency:</strong> {selectedVariant.caseCount} cases ({selectedVariant.percentage}%)
              </p>
              <p style={{ margin: '4px 0', wordBreak: 'break-all' }}>
                <strong>Associated Case IDs:</strong> {selectedVariant.caseIds.join(', ')}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Path Variants Section */}
      <div>
        <h3 style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: '0.5rem', color: '#0f172a' }}>
          Discovered Path Variants ({variants.length})
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}
            aria-label="Process Variants"
          >
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
                <th style={{ padding: '8px 12px' }}>Rank</th>
                <th style={{ padding: '8px 12px' }}>Path</th>
                <th style={{ padding: '8px 12px' }}>Cases</th>
                <th style={{ padding: '8px 12px' }}>Share (%)</th>
                <th style={{ padding: '8px 12px' }}>Completed</th>
                <th style={{ padding: '8px 12px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v, idx) => {
                const isSelected = selectedVariantKey === v.key;
                return (
                  <tr
                    key={v.key}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      background: isSelected ? '#eff6ff' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>#{idx + 1}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{ fontFamily: 'monospace', color: '#1e293b' }}>
                        {v.path.length > 0 ? v.path.join(' → ') : '(empty path)'}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px' }}>{v.caseCount}</td>
                    <td style={{ padding: '8px 12px' }}>{v.percentage}%</td>
                    <td style={{ padding: '8px 12px' }}>{v.completedCaseCount}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <button
                        type="button"
                        onClick={() => handleSelectVariant(isSelected ? null : v.key)}
                        style={{
                          padding: '3px 8px',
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
              {variants.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '12px', textAlign: 'center', color: '#64748b' }}>
                    No variants discovered.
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
