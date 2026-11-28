'use client';

import { useState } from 'react';
import { AnalysisPanel } from '../AnalysisPanel';
import { StatusLabel } from '../StatusLabel';
import { formatOverviewMinutes, formatOverviewNumber } from './formatters';
import type { OverviewVariantSummary } from './types';
import styles from './CycleTimeChart.module.css';

export interface CycleTimeChartProps {
  medianElapsedMin: number | null;
  bottleneckWaitMin: number | null;
  variants: readonly OverviewVariantSummary[] | null;
}

interface ChartPoint {
  id: string;
  shortLabel: string;
  label: string;
  medianMin: number;
  caseCount: number | null;
}

function buildSmoothCurvePath(
  points: ReadonlyArray<{ x: number; y: number }>,
): string {
  if (points.length === 0) {
    return '';
  }
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Prominent cycle-time trend & variant duration chart rendered using prepared
 * overview values without computing synthetic durations on the client.
 */
export function CycleTimeChart({
  medianElapsedMin,
  bottleneckWaitMin,
  variants,
}: CycleTimeChartProps) {
  const preparedPoints: ChartPoint[] = (variants ?? [])
    .filter(
      (variant) =>
        typeof variant.medianElapsedMin === 'number' &&
        Number.isFinite(variant.medianElapsedMin),
    )
    .map((variant, index) => ({
      id: variant.id,
      shortLabel: `Variant #${index + 1}`,
      label: variant.label?.trim() || `Variant #${index + 1}`,
      medianMin: variant.medianElapsedMin as number,
      caseCount: variant.caseCount,
    }));

  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  const hasChartSeries = preparedPoints.length > 0;
  const activeIndex =
    hasChartSeries && selectedIndex < preparedPoints.length ? selectedIndex : 0;

  const baselineMedian =
    typeof medianElapsedMin === 'number' && Number.isFinite(medianElapsedMin)
      ? medianElapsedMin
      : null;

  const waitTarget =
    typeof bottleneckWaitMin === 'number' && Number.isFinite(bottleneckWaitMin)
      ? bottleneckWaitMin
      : null;

  const maxDataVal = Math.max(
    1,
    baselineMedian ?? 0,
    waitTarget ?? 0,
    ...preparedPoints.map((p) => p.medianMin),
  );
  const yCeiling = Math.ceil((maxDataVal * 1.18) / 50) * 50 || 100;

  const svgWidth = 620;
  const svgHeight = 232;
  const padLeft = 48;
  const padRight = 46;
  const padTop = 34;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const toY = (val: number) =>
    padTop + plotH - Math.max(0, Math.min(1, val / yCeiling)) * plotH;

  const coords = preparedPoints.map((point, index) => {
    const x =
      preparedPoints.length === 1
        ? padLeft + plotW / 2
        : padLeft + (index / (preparedPoints.length - 1)) * plotW;
    return {
      ...point,
      x,
      y: toY(point.medianMin),
    };
  });

  const linePath = buildSmoothCurvePath(coords);
  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activePoint = coords[activeIndex] ?? null;
  const medianY = baselineMedian !== null ? toY(baselineMedian) : null;
  const waitY = waitTarget !== null ? toY(waitTarget) : null;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const val = Math.round(yCeiling * ratio);
    return { val, y: toY(val) };
  });

  return (
    <AnalysisPanel
      title="Cycle Time Profile"
      subtitle="Prepared elapsed duration (min) by variant alongside overall median and peak wait reference"
      headerMeta={
        <StatusLabel
          label={
            baselineMedian !== null
              ? `Median ${formatOverviewMinutes(baselineMedian)}`
              : 'Median: Unknown'
          }
          tone={baselineMedian !== null ? 'info' : 'neutral'}
          size="sm"
        />
      }
      headerActions={
        hasChartSeries ? (
          <div
            className={styles.pillTabs}
            role="tablist"
            aria-label="Inspect prepared variant duration"
          >
            {coords.map((pt, index) => {
              const isSelected = index === activeIndex;
              return (
                <button
                  key={pt.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={
                    isSelected
                      ? `${styles.pillTab} ${styles.pillTabActive}`
                      : styles.pillTab
                  }
                  onClick={() => setSelectedIndex(index)}
                >
                  #{index + 1}
                </button>
              );
            })}
          </div>
        ) : null
      }
    >
      {!hasChartSeries ? (
        <div className={styles.emptyChart}>
          <p className={styles.emptyChartTitle}>
            No variant cycle-time series supplied
          </p>
          <p className={styles.emptyChartCopy}>
            Overall Median Elapsed Time:{' '}
            <strong>{formatOverviewNumber(medianElapsedMin)} min</strong>.
            Variant-level median durations appear here when prepared by the
            analytics service.
          </p>
        </div>
      ) : (
        <div className={styles.chartWrap}>
          <div className={styles.legendRow}>
            <span className={styles.legendItem}>
              <span className={styles.legendDotPrimary} aria-hidden="true" />
              <span>Variant Median (min)</span>
            </span>
            {baselineMedian !== null ? (
              <span className={styles.legendItem}>
                <span className={styles.legendLineMedian} aria-hidden="true" />
                <span>
                  Dataset Median ({formatOverviewMinutes(baselineMedian)})
                </span>
              </span>
            ) : null}
            {waitTarget !== null ? (
              <span className={styles.legendItem}>
                <span className={styles.legendDotWait} aria-hidden="true" />
                <span>Peak Wait ({formatOverviewMinutes(waitTarget)})</span>
              </span>
            ) : null}
          </div>

          <div className={styles.svgFrame}>
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className={styles.svg}
              role="img"
              aria-label={`Cycle time chart showing prepared median durations across ${coords.length} variants`}
            >
              <defs>
                <linearGradient
                  id="plCycleArea"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#2458db" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#2458db" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {yTicks.map((tick) => (
                <g key={tick.val}>
                  <line
                    x1={padLeft}
                    y1={tick.y}
                    x2={svgWidth - padRight}
                    y2={tick.y}
                    className={styles.gridLine}
                  />
                  <text
                    x={padLeft - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    className={styles.axisLabel}
                  >
                    {tick.val}m
                  </text>
                </g>
              ))}

              {medianY !== null ? (
                <line
                  x1={padLeft}
                  y1={medianY}
                  x2={svgWidth - padRight}
                  y2={medianY}
                  className={styles.medianRefLine}
                />
              ) : null}

              {waitY !== null ? (
                <line
                  x1={padLeft}
                  y1={waitY}
                  x2={svgWidth - padRight}
                  y2={waitY}
                  className={styles.waitRefLine}
                />
              ) : null}

              {areaPath ? (
                <path d={areaPath} fill="url(#plCycleArea)" />
              ) : null}

              {linePath ? (
                <path d={linePath} className={styles.curveLine} />
              ) : null}

              {activePoint ? (
                <g>
                  <line
                    x1={activePoint.x}
                    y1={activePoint.y}
                    x2={activePoint.x}
                    y2={padTop + plotH}
                    className={styles.activeGuide}
                  />
                  <g
                    transform={`translate(${Math.min(Math.max(activePoint.x, padLeft + 74), svgWidth - padRight - 74)}, ${Math.max(activePoint.y - 26, 20)})`}
                  >
                    <rect
                      x="-72"
                      y="-16"
                      width="144"
                      height="26"
                      rx="8"
                      className={styles.tooltipPill}
                    />
                    <text
                      x="0"
                      y="1"
                      textAnchor="middle"
                      className={styles.tooltipText}
                    >
                      {activePoint.shortLabel} · {activePoint.medianMin} min
                    </text>
                  </g>
                </g>
              ) : null}

              {coords.map((pt, index) => {
                const isSelected = index === activeIndex;
                return (
                  <g key={pt.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 6 : 4}
                      className={
                        isSelected
                          ? styles.pointMarkerActive
                          : styles.pointMarker
                      }
                    />
                    <text
                      x={pt.x}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      className={styles.axisLabel}
                    >
                      {pt.shortLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {activePoint ? (
            <div className={styles.activeSummary}>
              <span className={styles.activeSummaryTitle}>
                {activePoint.label}
              </span>
              <span className={styles.activeSummaryMeta}>
                Median: <strong>{activePoint.medianMin} min</strong>
                {activePoint.caseCount !== null
                  ? ` · ${activePoint.caseCount} cases`
                  : ''}
              </span>
            </div>
          ) : null}
        </div>
      )}
    </AnalysisPanel>
  );
}
