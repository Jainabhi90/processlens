'use client';

import React from 'react';
import type { TransitionNode, TransitionEdge } from '@/intelligence/discovery';

interface InteractiveGraphCanvasProps {
  nodes: TransitionNode[];
  edges: TransitionEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
}

export function InteractiveGraphCanvas({
  nodes,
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

  // Calculate layout coordinates for nodes
  // Layout nodes along columns/ranks based on start/end or degree
  const startNodes = nodes.filter((n) => n.isStart);
  const endNodes = nodes.filter((n) => n.isEnd && !n.isStart);
  const intermediateNodes = nodes.filter((n) => !n.isStart && !n.isEnd);

  const ranks: TransitionNode[][] = [];
  if (startNodes.length > 0) ranks.push(startNodes);
  if (intermediateNodes.length > 0) {
    // split into chunks of up to 3 per column for aesthetic distribution
    const chunkSize = 3;
    for (let i = 0; i < intermediateNodes.length; i += chunkSize) {
      ranks.push(intermediateNodes.slice(i, i + chunkSize));
    }
  }
  if (endNodes.length > 0) ranks.push(endNodes);

  // If no start or end nodes were marked (e.g. single node or loops)
  if (ranks.length === 0) {
    ranks.push(nodes);
  }

  const nodePositions = new Map<string, { x: number; y: number; width: number; height: number }>();
  const colSpacing = 220;
  const rowSpacing = 90;
  const nodeWidth = 140;
  const nodeHeight = 50;

  ranks.forEach((rank, colIdx) => {
    const totalHeight = rank.length * rowSpacing;
    const startY = Math.max(50, 200 - totalHeight / 2);
    rank.forEach((node, rowIdx) => {
      nodePositions.set(node.id, {
        x: 60 + colIdx * colSpacing,
        y: startY + rowIdx * rowSpacing,
        width: nodeWidth,
        height: nodeHeight,
      });
    });
  });

  const canvasWidth = Math.max(700, ranks.length * colSpacing + 120);
  const maxRankLength = Math.max(...ranks.map((r) => r.length), 1);
  const canvasHeight = Math.max(400, maxRankLength * rowSpacing + 120);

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
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="#0284c7" />
          </marker>
          <marker
            id="arrowhead-non-sop"
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="#f59e0b" />
          </marker>
          <marker
            id="arrowhead-selected"
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="#2563eb" />
          </marker>
        </defs>

        {/* Draw Edges */}
        {edges.map((edge) => {
          const srcPos = nodePositions.get(edge.source);
          const tgtPos = nodePositions.get(edge.target);
          if (!srcPos || !tgtPos) return null;

          const isSelected = selectedEdgeId === edge.id;
          const strokeWidth = Math.min(6, Math.max(1.5, (edge.traversalCount / maxTraversal) * 5));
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
                  fontSize="10"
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

          if (isBackward) {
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
              key={edge.id}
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
                fontSize="10"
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
                ? '#ef4444'
                : node.inSop
                  ? '#0284c7'
                  : '#f59e0b';

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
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
                y={22}
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill="#0f172a"
              >
                {node.activity.length > 16 ? `${node.activity.slice(0, 14)}...` : node.activity}
              </text>
              <text
                x={pos.width / 2}
                y={38}
                textAnchor="middle"
                fontSize="10"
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
