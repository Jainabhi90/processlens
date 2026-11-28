import styles from './StatusLabel.module.css';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export type StatusSize = 'sm' | 'md';

export interface StatusLabelProps {
  /** Visible text label describing the status; never rely on color alone. */
  label: string;
  tone?: StatusTone;
  size?: StatusSize;
  /** Optional prefix rendered before the status label (for example, "Status:"). */
  prefix?: string;
  /** Shows a tone-specific non-color glyph alongside the text label. */
  showIndicator?: boolean;
  className?: string;
  'aria-label'?: string;
}

const TONE_CLASS_MAP: Record<StatusTone, string> = {
  neutral: styles.toneNeutral,
  info: styles.toneInfo,
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
};

const SIZE_CLASS_MAP: Record<StatusSize, string> = {
  sm: styles.sizeSm,
  md: styles.sizeMd,
};

function StatusIndicatorGlyph({ tone }: { tone: StatusTone }) {
  const svgProps = {
    width: 12,
    height: 12,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    focusable: 'false' as const,
  };

  switch (tone) {
    case 'success':
      return (
        <svg {...svgProps}>
          <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
        </svg>
      );
    case 'warning':
      return (
        <svg {...svgProps}>
          <path d="M8 3.2 13.5 13H2.5L8 3.2Z" />
          <path d="M8 7v2.5" />
        </svg>
      );
    case 'danger':
      return (
        <svg {...svgProps}>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5.2v3.3" />
          <circle cx="8" cy="11" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'info':
      return (
        <svg {...svgProps}>
          <circle cx="8" cy="8" r="5.5" />
          <circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'neutral':
      return (
        <svg {...svgProps}>
          <path d="M4.5 8h7" />
        </svg>
      );
  }
}

/**
 * Accessible status badge that always pairs semantic styling with a visible text label.
 */
export function StatusLabel({
  label,
  tone = 'neutral',
  size = 'sm',
  prefix,
  showIndicator = true,
  className,
  'aria-label': ariaLabel,
}: StatusLabelProps) {
  const rootClassName = [
    styles.status,
    TONE_CLASS_MAP[tone],
    SIZE_CLASS_MAP[size],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={rootClassName} aria-label={ariaLabel}>
      {showIndicator ? (
        <span className={styles.indicator} aria-hidden="true">
          <StatusIndicatorGlyph tone={tone} />
        </span>
      ) : null}
      {prefix ? <span className={styles.prefix}>{prefix}</span> : null}
      <span className={styles.label}>{label}</span>
    </span>
  );
}
