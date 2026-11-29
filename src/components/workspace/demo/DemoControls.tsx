'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import styles from './DemoControls.module.css';

export interface DemoControlsProps {
  onQuickLoadClick?: () => void;
  onStartDemoClick?: () => void;
  isLoading?: boolean;
  className?: string;
}

export function DemoControls({
  onQuickLoadClick,
  onStartDemoClick,
  isLoading = false,
  className,
}: DemoControlsProps) {
  const workspace = useOptionalWorkspaceDataset();
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);

  const activeDataset = workspace?.activeDataset;
  const hasActiveDataset = Boolean(workspace?.activeDatasetId);

  // Close modal on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showShortcuts) {
        setShowShortcuts(false);
      }
      if (e.key === '?' && !showShortcuts) {
        const target = e.target as HTMLElement | null;
        if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA')) {
          setShowShortcuts(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showShortcuts]);

  return (
    <>
      <div className={`${styles.bar} ${className ?? ''}`} role="toolbar" aria-label="Demonstration controls">
        <div className={styles.leftGroup}>
          <div className={styles.statusIndicator}>
            <span
              className={`${styles.dot} ${hasActiveDataset ? styles.dotActive : ''}`}
              aria-hidden="true"
            />
            <span>
              Workspace Dataset:{' '}
              {hasActiveDataset ? (
                <strong className={styles.datasetName}>{activeDataset?.name ?? workspace?.activeDatasetId}</strong>
              ) : (
                <em style={{ color: '#9ca3af' }}>None selected</em>
              )}
            </span>
          </div>

          {hasActiveDataset && (
            <Link
              href="/"
              style={{
                fontSize: '0.8125rem',
                color: 'var(--pl-primary-bg, #12634f)',
                fontWeight: 600,
                textDecoration: 'underline',
              }}
            >
              Open in Overview →
            </Link>
          )}
        </div>

        <div className={styles.rightGroup}>
          {!hasActiveDataset && onStartDemoClick && (
            <button
              type="button"
              className={styles.startDemoToolbarButton}
              onClick={onStartDemoClick}
              disabled={isLoading}
            >
              {isLoading ? '⏳ Loading...' : '🚀 Start Demo'}
            </button>
          )}

          {onQuickLoadClick && (
            <button
              type="button"
              className={styles.shortcutsButton}
              onClick={onQuickLoadClick}
            >
              ⚡ Choose Sample Workbook
            </button>
          )}

          <button
            type="button"
            className={styles.shortcutsButton}
            aria-haspopup="dialog"
            aria-expanded={showShortcuts}
            onClick={() => setShowShortcuts(true)}
          >
            ⌨ Shortcuts (?)
          </button>
        </div>
      </div>

      {showShortcuts && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-title"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className={styles.modalContent}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3 id="shortcuts-title">Keyboard Navigation</h3>
              <button
                type="button"
                className={styles.closeButton}
                aria-label="Close shortcuts dialog"
                onClick={() => setShowShortcuts(false)}
              >
                ✕
              </button>
            </div>

            <table className={styles.shortcutsTable}>
              <tbody>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>→</kbd>
                  </td>
                  <td>Next workflow step</td>
                </tr>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>←</kbd>
                  </td>
                  <td>Previous workflow step</td>
                </tr>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>1</kbd> .. <kbd className={styles.shortcutKey}>7</kbd>
                  </td>
                  <td>Jump directly to workflow stage (1 to 7)</td>
                </tr>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>Home</kbd> / <kbd className={styles.shortcutKey}>End</kbd>
                  </td>
                  <td>First / Last workflow step</td>
                </tr>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>Tab</kbd> / <kbd className={styles.shortcutKey}>Shift+Tab</kbd>
                  </td>
                  <td>Focus next / previous interactive control</td>
                </tr>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>?</kbd>
                  </td>
                  <td>Toggle keyboard shortcuts dialog</td>
                </tr>
                <tr>
                  <td>
                    <kbd className={styles.shortcutKey}>Esc</kbd>
                  </td>
                  <td>Close dialogs or clear focus</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
