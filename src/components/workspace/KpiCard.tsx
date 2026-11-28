import type { ReactNode } from 'react';
import { StatusLabel, type StatusTone } from './StatusLabel';
import styles from './KpiCard.module.css';

export type KpiTrendDirection = 'up' | 'down' | 'flat';
export type KpiAccent = 'navy' | 'teal' | 'neutral';
export type KpiSurfaceTone =
  | 'default'
  | 'hero'
  | 'peach'
  | 'mint'
  | 'ice'
  | 'lavender';

export interface KpiDelta {
  value: string;
  direction?: KpiTrendDirection;
  label?: string;
}

export interface KpiCardStatus {
  label: string;
  tone?: StatusTone;
}

export interface KpiCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  delta?: KpiDelta;
  status?: KpiCardStatus;
  accent?: KpiAccent;
  surface?: KpiSurfaceTone;
  /** Optional mini sparkline series normalized automatically into a compact SVG curve. */
  sparkline?: readonly number[];
  /** Shows the subtle circular corner indicator badge inspired by the wallet cards. */
  showCornerArrow?: boolean;
  footer?: ReactNode;
  className?: string;
}

const ACCENT_CLASS_MAP: Record<KpiAccent, string> = {
  navy: styles.accentNavy,
  teal: styles.accentTeal,
  neutral: styles.accentNeutral,
};

const SURFACE_CLASS_MAP: Record<KpiSurfaceTone, string> = {
  default: '',
  hero: styles.surfaceHero,
  peach: styles.surfacePeach,
  mint: styles.surfaceMint,
  ice: styles.surfaceIce,
  lavender: styles.surfaceLavender,
};

const DELTA_CLASS_MAP: Record<KpiTrendDirection, string> = {
  up: styles.deltaUp,
  down: styles.deltaDown,
  flat: styles.deltaFlat,
};

function DeltaArrow({ direction }: { direction: KpiTrendDirection }) {
  const props = {
    width: 11,
    height: 11,
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    focusable: 'false' as const,
  };

  if (direction === 'up') {
    return (
      <svg {...props}>
        <path d="M6 9.5V2.5" />
        <path d="M2.75 5.75 6 2.5l3.25 3.25" />
      </svg>
    );
  }

  if (direction === 'down') {
    return (
      <svg {...props}>
        <path d="M6 2.5v7" />
        <path d="M2.75 6.25 6 9.5l3.25-3.25" />
      </svg>
    );
  }

  return (
    <svg {...props}>
      <path d="M2.5 6h7" />
    </svg>
  );
}

function buildSparklinePath(values: readonly number[]): string {
  const clean = values.filter((n) => Number.isFinite(n));
  if (clean.length < 2) {
    return '';
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const width = 76;
  const height = 26;
  const padY = 3;

  const points = clean.map((v, i) => {
    const x = (i / (clean.length - 1)) * width;
    const y = padY + (1 - (v - min) / span) * (height - padY * 2);
    return { x, y };
  });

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
 * Reusable metric summary card with tabular numeral formatting, optional pastel/hero
 * surface hierarchy, compact sparkline curve, and status/delta indicators.
 */
export function KpiCard({
  label,
  value,
  subtitle,
  delta,
  status,
  accent = 'navy',
  surface = 'default',
  sparkline,
  showCornerArrow = false,
  footer,
  className,
}: KpiCardProps) {
  const rootClassName = [
    styles.card,
    ACCENT_CLASS_MAP[accent],
    SURFACE_CLASS_MAP[surface],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const deltaDirection = delta?.direction ?? 'flat';
  const sparkPath = sparkline ? buildSparklinePath(sparkline) : '';

  return (
    <article className={rootClassName}>
      <div className={styles.header}>
        <h3 className={styles.label}>{label}</h3>
        <div className={styles.headerMeta}>
          {status ? (
            <StatusLabel
              label={status.label}
              tone={status.tone ?? 'neutral'}
              size="sm"
            />
          ) : showCornerArrow ? (
            <span className={styles.cornerBadge} aria-hidden="true">
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                focusable="false"
              >
                <path d="M3.5 8.5 8.5 3.5" />
                <path d="M4.5 3.5h4v4" />
              </svg>
            </span>
          ) : null}
        </div>
      </div>

      <div className={styles.valueRow}>
        <div className={styles.valueBlock}>
          <p className={styles.value}>{value}</p>
          {delta ? (
            <span
              className={`${styles.delta} ${DELTA_CLASS_MAP[deltaDirection]}`}
            >
              <DeltaArrow direction={deltaDirection} />
              <span>{delta.value}</span>
              {delta.label ? (
                <span className={styles.deltaLabel}>{delta.label}</span>
              ) : null}
            </span>
          ) : null}
        </div>

        {sparkPath ? (
          <svg
            className={styles.sparkline}
            width="76"
            height="28"
            viewBox="0 0 76 28"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d={sparkPath}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        ) : null}
      </div>

      {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </article>
  );
}
