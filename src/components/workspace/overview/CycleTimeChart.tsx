'use client';
import { useState } from 'react';
import { AnalysisPanel } from '../AnalysisPanel';
import { formatOverviewMinutes } from './formatters';
import type { OverviewVariantSummary } from './types';
import styles from './CycleTimeChart.module.css';

export interface CycleTimeChartProps {
  medianElapsedMin: number | null;
  bottleneckWaitMin: number | null;
  variants: readonly OverviewVariantSummary[] | null;
}

/** Categorical variants use bars. A connected trend would imply an order in time. */
export function CycleTimeChart({ medianElapsedMin, variants }: CycleTimeChartProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const measured = (variants ?? []).filter(v => typeof v.medianElapsedMin === 'number' && Number.isFinite(v.medianElapsedMin));
  const max = Math.max(1, ...measured.map(v => v.medianElapsedMin ?? 0));
  const selected = measured.find(v => v.id === selectedId) ?? measured[0];
  return <AnalysisPanel title="Cycle Time Profile" subtitle="Completed-case median by process path. In-progress cases are excluded.">
    <p className={styles.baseline}>Dataset median <strong>{formatOverviewMinutes(medianElapsedMin)}</strong></p>
    {measured.length ? <>
      <div className={styles.bars} role="group" aria-label="Compare process path durations">
        {measured.map((variant) => <button type="button" key={variant.id}
          aria-pressed={variant.id === selected?.id} onClick={() => setSelectedId(variant.id)} className={styles.barRow}>
          <span>Path {(variants ?? []).findIndex(v => v.id === variant.id) + 1}</span><span className={styles.barTrack} aria-hidden="true"><span style={{ width: `${100 * (variant.medianElapsedMin ?? 0) / max}%` }} /></span>
          <strong>{formatOverviewMinutes(variant.medianElapsedMin)}</strong>
        </button>)}
      </div>
      <p className={styles.pathDescription}>{selected?.steps?.join(' → ') ?? selected?.label}</p>
    </> : <p className={styles.pathDescription}>There are no completed cases with measured duration for these paths yet.</p>}
  </AnalysisPanel>;
}
