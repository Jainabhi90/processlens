'use client';

import { useId, useState } from 'react';
import type { OverviewPeriod } from './types';
import { formatOverviewNumber } from './formatters';
import styles from './ElapsedTrend.module.css';

function hours(minutes: number | null) {
  return minutes === null ? 'Unknown' : `${formatOverviewNumber(minutes / 60)} h`;
}

function trendPath(values: readonly (number | null)[], x: (index: number) => number, y: (value: number) => number) {
  return values.map((value, index) => {
    if (value === null) return '';
    const command = index === 0 || values[index - 1] === null ? 'M' : 'L';
    return `${command} ${x(index)} ${y(value)}`;
  }).join(' ');
}

export function ElapsedTrend({ periods }: { periods: readonly OverviewPeriod[] }) {
  const id = useId();
  const [index, setIndex] = useState(Math.max(0, periods.length - 1));
  const activeIndex = Math.min(index, periods.length - 1);
  const active = periods[activeIndex];
  const median = periods.map((period) => period.medianMinutes);
  const upper = periods.map((period) => period.upperQuartileMinutes);
  const hasMedian = median.some((value) => value !== null);
  const hasUpper = upper.some((value) => value !== null);
  const step = Math.max(1, Math.ceil(Math.max(...median.map((v) => v ?? 0), ...upper.map((v) => v ?? 0)) / 240));
  const ticks = [4, 3, 2, 1, 0].map((i) => i * step);
  const x = (i: number) => periods.length === 1 ? 500 : 50 + i * 900 / (periods.length - 1);
  const y = (minutes: number) => 200 - minutes * 200 / (ticks[0] * 60);

  return (
    <section className={styles.card} aria-labelledby={`${id}-heading`}>
      <div className={styles.header}>
        <div>
          <h2 id={`${id}-heading`}>Cycle time</h2>
          <p>Opening to completed payment, grouped by two-week opening periods</p>
        </div>
        {active && hasMedian && (
          <label className={styles.control}>
            <span>Period</span>
            <select value={activeIndex} onChange={(event) => setIndex(Number(event.target.value))}>
              {periods.map((period, i) => <option key={period.label} value={i}>{period.label}</option>)}
            </select>
          </label>
        )}
      </div>
      {active && hasMedian ? (
        <>
          <div className={styles.legend}>
            <span><i aria-hidden="true" /> Median</span>
            {hasUpper && <span><i className={styles.dashed} aria-hidden="true" /> 75th percentile</span>}
          </div>
          <div className={styles.chart} aria-hidden="true">
            <div className={styles.ticks}>{ticks.map((tick) => <span key={tick}>{tick}h</span>)}</div>
            <div className={styles.plot}>
              <div className={styles.lines}>
                <svg viewBox="0 0 1000 200" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id={`${id}-fill`} x2="0" y2="1">
                      <stop stopColor="#7894ac" stopOpacity=".25" />
                      <stop offset="1" stopColor="#7894ac" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {ticks.map((tick) => <line className={styles.grid} key={tick} x2="1000" y1={y(tick * 60)} y2={y(tick * 60)} />)}
                  {periods.length > 1 && median.every((value) => value !== null) && (
                    <path d={`${trendPath(median, x, y)} L ${x(periods.length - 1)} 200 L ${x(0)} 200 Z`} fill={`url(#${id}-fill)`} />
                  )}
                  <line className={styles.guide} x1={x(activeIndex)} x2={x(activeIndex)} y2="200" />
                  {hasUpper && <path className={styles.upper} d={trendPath(upper, x, y)} />}
                  <path className={styles.median} d={trendPath(median, x, y)} />
                </svg>
                {periods.map((period, i) => period.medianMinutes === null ? null : (
                  <span key={period.label} className={styles.dot} data-active={i === activeIndex}
                    style={{ left: `${x(i) / 10}%`, top: `${y(period.medianMinutes) / 2}%` }} />
                ))}
                {periods.map((period, i) => period.upperQuartileMinutes === null ? null : (
                  <span key={period.label} className={styles.upperDot}
                    style={{ left: `${x(i) / 10}%`, top: `${y(period.upperQuartileMinutes) / 2}%` }} />
                ))}
              </div>
              <div className={styles.labels}>
                {periods.map((period, i) => <span key={period.label} style={{ left: `${x(i) / 10}%` }}>{period.label}</span>)}
              </div>
            </div>
          </div>
          <p className={styles.readout} aria-live="polite">
            <strong>{active.label}</strong>
            <span>Median <b>{hours(active.medianMinutes)}</b></span>
            <span>75th percentile <b>{hours(active.upperQuartileMinutes)}</b></span>
          </p>
        </>
      ) : <p className={styles.readout}>Cycle-time trend · Unknown</p>}
    </section>
  );
}
