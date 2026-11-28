'use client';

import React from 'react';
import type { TransitionNode, TransitionEdge } from '@/intelligence/discovery';

interface InteractiveGraphCanvasProps {
  nodes: TransitionNode[];
  activityOrder?: string[];
  edges: TransitionEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
}

export function InteractiveGraphCanvas({
  nodes,
  activityOrder = [],
  edges,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
}: InteractiveGraphCanvasProps) {
  if (nodes.length === 0) {
    return (
      <div
        style={{
          height: 400,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f8fafc',
          borderRadius: 8,
          border: '1px dashed #cbd5e1',
          color: '#64748b',
        }}
      >
        No process nodes available in this dataset.
      </div>
    );
  }

  // Use the most frequent observed path as a reading order. Extra activities
  // remain visible after it; no event order or process metric is changed.
  const activityRank = new Map([...new Set(activityOrder)].map((name, i) => [name, i]));
  const ordered = [...nodes].sort((a, b) => (activityRank.get(a.activity) ?? nodes.length) - (activityRank.get(b.activity) ?? nodes.length) || a.activity.localeCompare(b.activity));
  const nodePositions = new Map<string, { x: number; y: number; width: number; height: number }>();
  const colSpacing = 250;
  const nodeWidth = 190;
  const nodeHeight = 76;
  ordered.forEach((node, index) => nodePositions.set(node.id, { x: 40 + index * colSpacing, y: 110, width: nodeWidth, height: nodeHeight }));
  const canvasWidth = Math.max(700, ordered.length * colSpacing + 40);
  const canvasHeight = 300;

  // Max traversal for edge thickness scaling
  const maxTraversal = Math.max(...edges.map((e) => e.traversalCount), 1);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: canvasHeight,
        overflow: 'auto',
        background: '#f8fafc',
        borderRadius: 8,
        border: '1px solid #e2e8f0',
      }}
    >
      <svg
        width={canvasWidth}
        height={canvasHeight}
        style={{ display: 'block', overflow: 'visible' }}
        aria-label="Process Transition Graph"
      >
        <defs>
          <marker
            id="arrowhead-sop"
            markerUnits="userSpaceOnUse"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <polygon points="0 0, 8 4, 0 8" fill="#0284c7" />
          </marker>
          <marker
            id="arrowhead-non-sop"
            markerUnits="userSpaceOnUse"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <polygon points="0 0, 8 4, 0 8" fill="#f59e0b" />
          </marker>
          <marker
            id="arrowhead-selected"
            markerUnits="userSpaceOnUse"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <polygon points="0 0, 8 4, 0 8" fill="#2563eb" />
          </marker>
        </defs>

        {/* Draw Edges */}
        {edges.map((edge) => {
          const srcPos = nodePositions.get(edge.source);
          const tgtPos = nodePositions.get(edge.target);
          if (!srcPos || !tgtPos) return null;

          const isSelected = selectedEdgeId === edge.id;
          const strokeWidth = Math.min(3, Math.max(1.5, (edge.traversalCount / maxTraversal) * 3));
          const color = isSelected ? '#2563eb' : edge.inSop ? '#0284c7' : '#f59e0b';
          const markerId = isSelected
            ? 'url(#arrowhead-selected)'
            : edge.inSop
              ? 'url(#arrowhead-sop)'
              : 'url(#arrowhead-non-sop)';

          if (edge.isSelfLoop) {
            // Self-loop arc on top of the node
            const loopX = srcPos.x + nodeWidth / 2;
            const loopY = srcPos.y;
            const pathData = `M ${loopX - 20} ${loopY} C ${loopX - 30} ${loopY - 45}, ${loopX + 30} ${loopY - 45}, ${loopX + 20} ${loopY}`;
            return (
              <g
                key={edge.id}
                onClick={() => onSelectEdge(isSelected ? null : edge.id)}
                style={{ cursor: 'pointer' }}
              >
                <path
                  d={pathData}
                  fill="none"
                  stroke={color}
                  strokeWidth={strokeWidth}
                  markerEnd={markerId}
                />
                <text
                  x={loopX}
                  y={loopY - 48}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="600"
                  fill={color}
                >
                  {edge.traversalCount}x
                </text>
              </g>
            );
          }

          // Direct or curved path between nodes
          const startX = srcPos.x + nodeWidth;
          const startY = srcPos.y + nodeHeight / 2;
          const endX = tgtPos.x;
          const endY = tgtPos.y + nodeHeight / 2;

          // If backwards edge or target is to the left, curve around
          const isBackward = endX <= startX;
          let pathData: string;
          let labelX: number;
          let labelY: number;

          if (!isBackward && tgtPos.x - srcPos.x > colSpacing + 1) {
            const archY = 45;
            pathData = `M ${srcPos.x + nodeWidth / 2} ${srcPos.y} C ${srcPos.x + nodeWidth / 2} ${archY}, ${tgtPos.x + nodeWidth / 2} ${archY}, ${tgtPos.x + nodeWidth / 2} ${tgtPos.y}`;
            labelX = (srcPos.x + tgtPos.x + nodeWidth) / 2; labelY = archY + 12;
          } else if (isBackward) {
            const offsetY = 40;
            pathData = `M ${srcPos.x + nodeWidth / 2} ${srcPos.y + nodeHeight} C ${srcPos.x + nodeWidth / 2} ${srcPos.y + nodeHeight + offsetY}, ${tgtPos.x + nodeWidth / 2} ${tgtPos.y + nodeHeight + offsetY}, ${tgtPos.x + nodeWidth / 2} ${tgtPos.y + nodeHeight}`;
            labelX = (srcPos.x + tgtPos.x + nodeWidth) / 2;
            labelY = Math.max(srcPos.y, tgtPos.y) + nodeHeight + offsetY - 4;
          } else {
            const dx = endX - startX;
            pathData = `M ${startX} ${startY} C ${startX + dx / 2} ${startY}, ${endX - dx / 2} ${endY}, ${endX} ${endY}`;
            labelX = (startX + endX) / 2;
            labelY = (startY + endY) / 2 - 6;
          }

          return (
            <g
              key={edge.id} role="button" tabIndex={0}
              aria-label={`${edge.caseCount} cases from ${nodes.find(n => n.id === edge.source)?.activity} to ${nodes.find(n => n.id === edge.target)?.activity}`}
              aria-pressed={isSelected} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectEdge(isSelected ? null : edge.id); } }}
              onClick={() => onSelectEdge(isSelected ? null : edge.id)}
              style={{ cursor: 'pointer' }}
            >
              {/* Invisible wider hit area */}
              <path d={pathData} fill="none" stroke="transparent" strokeWidth={14} />
              <path
                d={pathData}
                fill="none"
                stroke={color}
                strokeWidth={strokeWidth}
                strokeDasharray={edge.inSop ? undefined : '4 3'}
                markerEnd={markerId}
              />
              <text
                x={labelX}
                y={labelY}
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill={color}
                style={{ background: '#fff' }}
              >
                {edge.traversalCount} ({edge.caseCount}c)
              </text>
            </g>
          );
        })}

        {/* Draw Nodes */}
        {nodes.map((node) => {
          const pos = nodePositions.get(node.id);
          if (!pos) return null;

          const isSelected = selectedNodeId === node.id;
          const borderColor = isSelected
            ? '#2563eb'
            : node.isStart
              ? '#10b981'
              : node.isEnd
                ? '#64748b'
                : node.inSop
                  ? '#0284c7'
                  : '#f59e0b';

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              role="button" tabIndex={0} aria-label={`${node.activity}, ${node.caseCount} cases`}
              aria-pressed={isSelected} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectNode(isSelected ? null : node.id); } }}
              onClick={() => onSelectNode(isSelected ? null : node.id)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                width={pos.width}
                height={pos.height}
                rx={6}
                fill={isSelected ? '#eff6ff' : '#ffffff'}
                stroke={borderColor}
                strokeWidth={isSelected ? 2.5 : 1.5}
                filter="drop-shadow(0 1px 2px rgb(0 0 0 / 0.05))"
              />
              <text
                x={pos.width / 2}
                y={25}
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill="#0f172a"
              >
                <title>{node.activity}</title>
                <tspan x={pos.width / 2}>{node.activity.slice(0, 24)}</tspan>
                {node.activity.length > 24 && <tspan x={pos.width / 2} dy="16">{node.activity.slice(24, 48)}{node.activity.length > 48 ? '…' : ''}</tspan>}
              </text>
              <text
                x={pos.width / 2}
                y={60}
                textAnchor="middle"
                fontSize="12"
                fill="#64748b"
              >
                {node.caseCount} cases ({node.totalOccurrences}x)
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
