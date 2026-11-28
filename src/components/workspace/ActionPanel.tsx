import type { ReactNode } from 'react';
import { useId } from 'react';
import { ActionControl, type WorkspaceAction } from './ActionControl';
import styles from './ActionPanel.module.css';

export interface ActionPanelProps {
  title: string;
  description?: string;
  eyebrow?: string;
  status?: ReactNode;
  primaryAction?: WorkspaceAction;
  secondaryAction?: WorkspaceAction;
  /** 'hero' uses the dark obsidian primary surface inspired by the wallet card; 'cobalt'/'neutral' use white cards. */
  tone?: 'hero' | 'cobalt' | 'neutral';
  /** Enables subtle border/focus highlight when the panel holds interactive controls. */
  interactive?: boolean;
  /** Controls horizontal alignment of the action buttons row. */
  alignActions?: 'start' | 'center';
  headingLevel?: 'h2' | 'h3';
  children?: ReactNode;
  className?: string;
}

/**
 * Distinct action-oriented container for workbook selection, onboarding empty
 * states, and primary workflow next steps.
 */
export function ActionPanel({
  title,
  description,
  eyebrow,
  status,
  primaryAction,
  secondaryAction,
  tone = 'cobalt',
  interactive = false,
  alignActions = 'start',
  headingLevel = 'h2',
  children,
  className,
}: ActionPanelProps) {
  const headingId = useId();
  const Heading = headingLevel;

  const rootClassName = [
    styles.panel,
    tone === 'hero'
      ? styles.toneHero
      : tone === 'neutral'
        ? styles.toneNeutral
        : '',
    interactive ? styles.interactive : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={rootClassName} aria-labelledby={headingId}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
          <Heading id={headingId} className={styles.title}>
            {title}
          </Heading>
          {description ? (
            <p className={styles.description}>{description}</p>
          ) : null}
        </div>
        {status ? <div className={styles.statusSlot}>{status}</div> : null}
      </div>

      {children ? <div className={styles.body}>{children}</div> : null}

      {primaryAction || secondaryAction ? (
        <div
          className={
            alignActions === 'center'
              ? `${styles.actions} ${styles.actionsCenter}`
              : styles.actions
          }
        >
          {primaryAction ? (
            <ActionControl action={primaryAction} variant="primary" />
          ) : null}
          {secondaryAction ? (
            <ActionControl action={secondaryAction} variant="secondary" />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
