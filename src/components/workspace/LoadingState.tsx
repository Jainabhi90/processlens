import styles from './LoadingState.module.css';

export type LoadingVariant = 'inline' | 'card' | 'panel';

export interface LoadingStateProps {
  label?: string;
  description?: string;
  variant?: LoadingVariant;
  /** Number of decorative skeleton rows rendered in card/panel variants. */
  rows?: number;
  className?: string;
}

const VARIANT_CLASS_MAP: Record<LoadingVariant, string> = {
  inline: styles.variantInline,
  card: styles.variantCard,
  panel: styles.variantPanel,
};

/**
 * Accessible loading indicator with polite live-region announcements and reduced-motion support.
 */
export function LoadingState({
  label = 'Loading workspace data…',
  description,
  variant = 'panel',
  rows = 3,
  className,
}: LoadingStateProps) {
  const rootClassName = [
    styles.container,
    VARIANT_CLASS_MAP[variant],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const skeletonCount = variant === 'inline' ? 0 : Math.max(0, Math.min(rows, 8));

  return (
    <div className={rootClassName} role="status" aria-live="polite">
      <div className={styles.headerRow}>
        <span className={styles.spinner} aria-hidden="true" />
        <div className={styles.textGroup}>
          <p className={styles.label}>{label}</p>
          {description ? (
            <p className={styles.description}>{description}</p>
          ) : null}
        </div>
      </div>

      {skeletonCount > 0 ? (
        <div className={styles.skeletonList} aria-hidden="true">
          {Array.from({ length: skeletonCount }, (_, index) => (
            <div
              key={index}
              className={
                index === skeletonCount - 1
                  ? `${styles.skeletonRow} ${styles.skeletonRowShort}`
                  : styles.skeletonRow
              }
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
