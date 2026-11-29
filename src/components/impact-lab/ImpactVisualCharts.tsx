'use client';

import React from 'react';
import type { SimulationResult } from '@/contracts/handoff';
import type { ImpactScenario } from './types';
import {
  toScenarioComparisonRow,
  formatMinutes,
} from './adapters';

interface ImpactVisualChartsProps {
  scenarios: ImpactScenario[];
  results: Record<string, SimulationResult>;
}

export function ImpactVisualCharts({ scenarios, results }: ImpactVisualChartsProps) {
  const comparisonRows = scenarios
    .filter((s) => Boolean(results[s.id]))
    .map((s) => toScenarioComparisonRow(s, results[s.id]));

  if (comparisonRows.length === 0) {
    return null;
  }

  // Find baseline
  const firstResult = results[scenarios[0].id] ?? Object.values(results)[0];
  const baselineMedian = firstResult.baseline.elapsed.median ?? 0;
  const baselineMean = firstResult.baseline.elapsed.mean ?? 0;

  // Max value for duration chart scaling
  const maxDuration = Math.max(
    baselineMedian,
    baselineMean,
    ...comparisonRows.map((r) => Math.max(r.projectedMedianMin ?? 0, r.projectedMeanMin ?? 0))
  );

  // Max value for queue saved chart scaling
  const maxQueueSaved = Math.max(
    1,
    ...comparisonRows.map((r) => r.queueTimeSavedMin ?? 0)
  );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
      {/* 1. Duration Comparison Chart */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 750, margin: 0, color: '#0f172a' }}>
            Median & Mean Elapsed Duration (min)
          </h3>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Lower is faster; comparing Baseline vs What-If Scenarios
          </span>
        </div>

        {/* Legend */}
        <div style={{ display: 'flex', gap: '1rem', fontSize: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 10, height: 10, background: '#2563eb', borderRadius: 2 }} />
            <span style={{ color: '#475569', fontWeight: 600 }}>Median Elapsed</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 10, height: 10, background: '#9333ea', borderRadius: 2 }} />
            <span style={{ color: '#475569', fontWeight: 600 }}>Mean Elapsed</span>
          </div>
        </div>

        {/* Chart Bars */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {/* Baseline bar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 650, color: '#334155' }}>
              <span>Baseline (Measured)</span>
              <span>{formatMinutes(baselineMedian)} med / {formatMinutes(baselineMean)} mean</span>
            </div>
            <div style={{ display: 'flex', height: 16, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden', gap: 2 }}>
              <div
                style={{
                  width: `${maxDuration > 0 ? (baselineMedian / maxDuration) * 100 : 0}%`,
                  background: '#2563eb',
                  transition: 'width 0.3s ease',
                }}
              />
              <div
                style={{
                  width: `${maxDuration > 0 ? (baselineMean / maxDuration) * 100 : 0}%`,
                  background: '#9333ea',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>

          {/* Scenario Bars */}
          {comparisonRows.map((r) => {
            const med = r.projectedMedianMin ?? 0;
            const avg = r.projectedMeanMin ?? 0;
            return (
              <div key={r.scenarioId} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 650, color: '#0f172a' }}>
                  <span>{r.scenarioName}</span>
                  <span style={{ color: '#15803d' }}>
                    {formatMinutes(med)} med ({r.deltaMedianMin ? `${r.deltaMedianMin} min` : '0 min'})
                  </span>
                </div>
                <div style={{ display: 'flex', height: 16, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden', gap: 2 }}>
                  <div
                    style={{
                      width: `${maxDuration > 0 ? (med / maxDuration) * 100 : 0}%`,
                      background: '#3b82f6',
                      transition: 'width 0.3s ease',
                    }}
                  />
                  <div
                    style={{
                      width: `${maxDuration > 0 ? (avg / maxDuration) * 100 : 0}%`,
                      background: '#a855f7',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Projected Queue Time Saved Chart */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 750, margin: 0, color: '#0f172a' }}>
            Projected Queue Time Saved (min)
          </h3>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Higher is better; total gross minutes compressed from waiting stages
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {comparisonRows.map((r) => {
            const saved = r.queueTimeSavedMin ?? 0;
            const pctOfMax = maxQueueSaved > 0 ? (saved / maxQueueSaved) * 100 : 0;
            return (
              <div key={r.scenarioId} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 650, color: '#0f172a' }}>
                  <span>{r.scenarioName}</span>
                  <span style={{ color: '#15803d', fontWeight: 700 }}>
                    +{formatMinutes(saved)} saved ({r.queueReductionPercent ? `${r.queueReductionPercent}%` : '0%'})
                  </span>
                </div>
                <div style={{ width: '100%', height: 16, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${pctOfMax}%`,
                      height: '100%',
                      background: '#16a34a',
                      borderRadius: 4,
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Case Eligibility & Compliance Ratio */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 750, margin: 0, color: '#0f172a' }}>
            Case Population & Compliance Guard Ratio
          </h3>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Eligible (green) vs Guard-excluded (amber)
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {comparisonRows.map((r) => {
            const eligiblePct = r.eligibleRatio * 100;
            const excludedPct = 100 - eligiblePct;
            return (
              <div key={r.scenarioId} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 650, color: '#0f172a' }}>
                  <span>{r.scenarioName}</span>
                  <span>
                    {r.eligibleCaseCount} eligible / {r.rejectedCaseCount} excluded
                  </span>
                </div>
                <div style={{ display: 'flex', height: 16, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${eligiblePct}%`,
                      height: '100%',
                      background: '#16a34a',
                      transition: 'width 0.3s ease',
                    }}
                  />
                  <div
                    style={{
                      width: `${excludedPct}%`,
                      height: '100%',
                      background: '#f59e0b',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
