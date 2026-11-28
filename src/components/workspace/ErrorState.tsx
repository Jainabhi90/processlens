import { ActionControl, type WorkspaceAction } from './ActionControl';
import type { WorkspaceHeadingLevel } from './EmptyState';
import { StatusLabel } from './StatusLabel';
import styles from './ErrorState.module.css';

export interface ErrorStateProps {
  title?: string;
  message: string;
  code?: string;
  details?: string;
  onRetry?: () => void;
  retryLabel?: string;
  action?: WorkspaceAction;
  headingLevel?: WorkspaceHeadingLevel;
  className?: string;
}

/**
 * Accessible alert panel for recoverable errors with visible status labeling and retry actions.
 */
export function ErrorState({
  title = 'Unable to load workspace view',
  message,
  code,
  details,
  onRetry,
  retryLabel = 'Try again',
  action,
  headingLevel = 'h2',
  className,
}: ErrorStateProps) {
  const Heading = headingLevel;
  const rootClassName = [styles.container, className].filter(Boolean).join(' ');
  const statusText = 'Connection problem';

  return (
    <section className={rootClassName} role="alert">
      <div className={styles.headerRow}>
        <StatusLabel label={statusText} tone="danger" size="sm" />
        <Heading className={styles.title}>{title}</Heading>
      </div>

      <p className={styles.message}>{message === 'An unexpected error occurred.' ? 'We couldn’t load this view. Please try again in a moment.' : message}</p>

      {code || details ? <details className={styles.diagnostics}><summary>Technical details</summary><pre className={styles.details}>{[code ? `Error: ${code}` : null, details].filter(Boolean).join('\n')}</pre></details> : null}

      {onRetry || action ? (
        <div className={styles.actions}>
          {onRetry ? (
            <ActionControl
              action={{ label: retryLabel, onClick: onRetry }}
              variant="primary"
            />
          ) : null}
          {action ? (
            <ActionControl
              action={action}
              variant={onRetry ? 'secondary' : 'primary'}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
