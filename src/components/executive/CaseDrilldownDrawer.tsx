'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import styles from './ExecutiveDashboard.module.css';

export interface CaseDrilldownDrawerProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  caseIds: string[];
  onClose: () => void;
}

export function CaseDrilldownDrawer({
  isOpen,
  title,
  subtitle,
  caseIds,
  onClose,
}: CaseDrilldownDrawerProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.drawerOverlay}
      data-testid="case-drilldown-drawer"
      onClick={onClose}
    >
      <div className={styles.drawer} onClick={(e) => e.stopPropagation()}>
        <div className={styles.drawerHeader}>
          <div>
            <h3 className={styles.drawerTitle}>{title}</h3>
            {subtitle ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--pl-cobalt-500, #42678d)', marginTop: '2px' }}>
                {subtitle}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close drawer"
          >
            ×
          </button>
        </div>

        <div className={styles.drawerBody}>
          <div style={{ fontSize: '0.825rem', color: 'var(--pl-cobalt-600, #304f75)' }}>
            Showing <strong>{caseIds.length}</strong> affected {caseIds.length === 1 ? 'case' : 'cases'}:
          </div>

          {caseIds.length === 0 ? (
            <div style={{ color: 'var(--pl-cobalt-500, #42678d)', padding: '1rem 0' }}>
              No cases matching this criteria.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {caseIds.map((cid) => (
                <Link
                  key={cid}
                  href={`/cases/${encodeURIComponent(cid)}`}
                  className={styles.caseRow}
                >
                  <span className={styles.caseRowId}>{cid}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--pl-navy-active, #2458db)', fontWeight: 600 }}>
                    Open Case Detail →
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
