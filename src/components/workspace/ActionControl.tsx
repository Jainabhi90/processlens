import Link from 'next/link';
import styles from './ActionControl.module.css';

export interface WorkspaceAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface ActionControlProps {
  action: WorkspaceAction;
  variant?: 'primary' | 'secondary';
}

/**
 * Shared link/button action control with consistent keyboard focus rings.
 */
export function ActionControl({
  action,
  variant = 'primary',
}: ActionControlProps) {
  const className = `${styles.action} ${
    variant === 'primary' ? styles.primary : styles.secondary
  }`;

  if (action.href) {
    return (
      <Link href={action.href} className={className} onClick={action.onClick}>
        {action.label}
      </Link>
    );
  }

  return (
    <button type="button" className={className} onClick={action.onClick}>
      {action.label}
    </button>
  );
}
