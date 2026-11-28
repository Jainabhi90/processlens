import type { ReactNode } from 'react';
import { StatusLabel, type StatusTone } from './StatusLabel';
import styles from './KpiCard.module.css';

export type KpiTrendDirection = 'up' | 'down' | 'flat';
export type KpiAccent = 'navy' | 'teal' | 'neutral';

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
  footer?: ReactNode;
  className?: string;
}

const ACCENT_CLASS_MAP: Record<KpiAccent, string> = {
  navy: styles.accentNavy,
  teal: styles.accentTeal,
  neutral: styles.accentNeutral,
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

/**
 * Reusable metric summary card with tabular numeral formatting, optional status badge,
 * and directional delta indicator.
 */
export function KpiCard({
  label,
  value,
  subtitle,
  delta,
  status,
  accent = 'navy',
  footer,
  className,
}: KpiCardProps) {
  const rootClassName = [styles.card, ACCENT_CLASS_MAP[accent], className]
    .filter(Boolean)
    .join(' ');

  const deltaDirection = delta?.direction ?? 'flat';

  return (
    <article className={rootClassName}>
      <div className={styles.header}>
        <h3 className={styles.label}>{label}</h3>
        {status ? (
          <StatusLabel
            label={status.label}
            tone={status.tone ?? 'neutral'}
            size="sm"
          />
        ) : null}
      </div>

      <div className={styles.valueRow}>
        <p className={styles.value}>{value}</p>
        {delta ? (
          <span className={`${styles.delta} ${DELTA_CLASS_MAP[deltaDirection]}`}>
            <DeltaArrow direction={deltaDirection} />
            <span>{delta.value}</span>
            {delta.label ? (
              <span className={styles.deltaLabel}>{delta.label}</span>
            ) : null}
          </span>
        ) : null}
      </div>

      {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </article>
  );
}
