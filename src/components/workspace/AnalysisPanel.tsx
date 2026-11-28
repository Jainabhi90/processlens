import type { ReactNode } from 'react';
import { useId } from 'react';
import styles from './AnalysisPanel.module.css';

export interface AnalysisPanelProps {
  title: string;
  subtitle?: string;
  headerMeta?: ReactNode;
  headerActions?: ReactNode;
  /** Removes body padding so tables and ledgers align flush with panel edges. */
  flushBody?: boolean;
  headingLevel?: 'h2' | 'h3';
  children: ReactNode;
  className?: string;
}

/**
 * Structured analysis panel with a cool-slate header band and roomy body for
 * tables, timelines, paths, or findings without nested card clutter.
 */
export function AnalysisPanel({
  title,
  subtitle,
  headerMeta,
  headerActions,
  flushBody = false,
  headingLevel = 'h2',
  children,
  className,
}: AnalysisPanelProps) {
  const headingId = useId();
  const Heading = headingLevel;
  const rootClassName = [styles.panel, className].filter(Boolean).join(' ');

  return (
    <section className={rootClassName} aria-labelledby={headingId}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.titleRow}>
            <Heading id={headingId} className={styles.title}>
              {title}
            </Heading>
            {headerMeta}
          </div>
          {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
        </div>

        {headerActions ? (
          <div className={styles.headerRight}>{headerActions}</div>
        ) : null}
      </header>

      <div className={flushBody ? styles.bodyFlush : styles.body}>
        {children}
      </div>
    </section>
  );
}
