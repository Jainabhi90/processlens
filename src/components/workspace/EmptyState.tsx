import type { ReactNode } from 'react';
import { ActionControl, type WorkspaceAction } from './ActionControl';
import { StatusLabel } from './StatusLabel';
import styles from './EmptyState.module.css';

export type WorkspaceHeadingLevel = 'h2' | 'h3' | 'h4';

export interface EmptyStateProps {
  title: string;
  description?: string;
  statusLabel?: string;
  icon?: ReactNode;
  action?: WorkspaceAction;
  secondaryAction?: WorkspaceAction;
  headingLevel?: WorkspaceHeadingLevel;
  className?: string;
}

/**
 * Reusable empty-state panel for workspace views awaiting imported or filtered data.
 */
export function EmptyState({
  title,
  description,
  statusLabel,
  icon,
  action,
  secondaryAction,
  headingLevel = 'h2',
  className,
}: EmptyStateProps) {
  const Heading = headingLevel;
  const rootClassName = [styles.container, className].filter(Boolean).join(' ');

  return (
    <section className={rootClassName}>
      <div className={styles.iconBox} aria-hidden="true">
        {icon ?? (
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            focusable="false"
          >
            <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4l2 2H18.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z" />
            <path d="M9 13h6" />
          </svg>
        )}
      </div>

      {statusLabel ? <StatusLabel label={statusLabel} tone="neutral" /> : null}

      <Heading className={styles.title}>{title}</Heading>

      {description ? <p className={styles.description}>{description}</p> : null}

      {action || secondaryAction ? (
        <div className={styles.actions}>
          {action ? <ActionControl action={action} variant="primary" /> : null}
          {secondaryAction ? (
            <ActionControl action={secondaryAction} variant="secondary" />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
