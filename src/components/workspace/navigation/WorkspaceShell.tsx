'use client';

import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  WorkspaceDatasetProvider,
  useOptionalWorkspaceDataset,
} from './DatasetContext';
import { DatasetSelector } from './DatasetSelector';
import {
  isCaseDetailPathname,
  type WorkspaceDatasetConfig,
} from './datasetState';
import { NavIcon } from './NavIcon';
import {
  WORKSPACE_NAV_GROUPS,
  WORKSPACE_NAV_ITEMS,
  isWorkspaceRouteActive,
} from './navItems';
import tokens from '../tokens.module.css';
import styles from './WorkspaceShell.module.css';
import type { DatasetMetadata } from '@/contracts/handoff';

export interface WorkspaceShellProps {
  children?: ReactNode;
  datasetConfig?: WorkspaceDatasetConfig;
  caseListHref?: string;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface NavGroupsProps {
  pathname: string | null;
  onNavigate?: () => void;
}

function WorkspaceNavGroups({ pathname, onNavigate }: NavGroupsProps) {
  return (
    <div className={styles.navListWrap}>
      {WORKSPACE_NAV_GROUPS.map((group) => {
        const groupItems = WORKSPACE_NAV_ITEMS.filter(
          (item) => item.group === group.id,
        );
        return (
          <div key={group.id} className={styles.navGroup}>
            <p className={styles.navGroupLabel}>{group.label}</p>
            <ul className={styles.navList}>
              {groupItems.map((item) => {
                const href = item.id === 'overview' && pathname === '/preview/overview'
                  ? pathname
                  : item.href;
                const active = isWorkspaceRouteActive(pathname, { href, match: item.match });
                return (
                  <li key={item.id}>
                    <Link
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={
                        active
                          ? `${styles.navLink} ${styles.navLinkActive}`
                          : styles.navLink
                      }
                      onClick={onNavigate}
                    >
                      <span className={styles.navIcon}>
                        <NavIcon name={item.icon} />
                      </span>
                      <span className={styles.navLabel}>{item.label}</span>
                      {active ? (
                        <span
                          className={styles.activeIndicator}
                          aria-hidden="true"
                        />
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Shared ProcessLens workspace shell with sticky top header, dataset selector,
 * responsive desktop sidebar, active-route highlighting, and a keyboard-accessible
 * mobile drawer.
 */
export function WorkspaceShell({
  children,
  datasetConfig,
  caseListHref = '/cases',
}: WorkspaceShellProps) {
  const existingDatasetContext = useOptionalWorkspaceDataset();
  const [loadedDatasetConfig, setLoadedDatasetConfig] =
    useState<WorkspaceDatasetConfig>({
      status: 'loading',
      options: [],
    });

  useEffect(() => {
    if (datasetConfig) {
      return;
    }

    const controller = new AbortController();

    fetch('/api/v1/datasets', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Dataset list request failed with HTTP ${response.status}.`);
        }
        return (await response.json()) as { data?: DatasetMetadata[] };
      })
      .then((body) => {
        if (controller.signal.aborted) return;

        const options = (body.data ?? []).map((dataset) => ({
          datasetId: dataset.datasetId,
          name: dataset.name,
          scenario: dataset.scenario,
        }));

        setLoadedDatasetConfig(
          options.length > 0
            ? { status: 'ready', options }
            : { status: 'empty', options: [] },
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadedDatasetConfig({
          status: 'unavailable',
          options: [],
          statusMessage:
            error instanceof Error
              ? error.message
              : 'Dataset service is unavailable.',
        });
      });

    return () => controller.abort();
  }, [datasetConfig]);

  if (existingDatasetContext) {
    return (
      <WorkspaceShellContent caseListHref={caseListHref}>
        {children}
      </WorkspaceShellContent>
    );
  }

  return (
    <WorkspaceDatasetProvider config={datasetConfig ?? loadedDatasetConfig}>
      <WorkspaceShellContent caseListHref={caseListHref}>
        {children}
      </WorkspaceShellContent>
    </WorkspaceDatasetProvider>
  );
}

function WorkspaceShellContent({
  children,
  caseListHref,
}: {
  children: ReactNode;
  caseListHref: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const mobileDrawerId = useId();
  const mobileTitleId = useId();

  // Key drawer open state to the pathname where it was opened so route changes
  // close the drawer without needing setState inside an effect.
  const [openPathname, setOpenPathname] = useState<string | null>(null);
  const isMobileMenuOpen = openPathname !== null && openPathname === pathname;

  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);
  const restoreFocusOnCloseRef = useRef(false);

  const openMobileMenu = useCallback(() => {
    restoreFocusOnCloseRef.current = true;
    setOpenPathname(pathname ?? '/');
  }, [pathname]);

  const dismissMobileMenu = useCallback(() => {
    restoreFocusOnCloseRef.current = true;
    setOpenPathname(null);
  }, []);

  const handleNavItemClick = useCallback(() => {
    restoreFocusOnCloseRef.current = false;
    setOpenPathname(null);
  }, []);

  useEffect(() => {
    if (isMobileMenuOpen && !wasOpenRef.current) {
      closeButtonRef.current?.focus();
    } else if (!isMobileMenuOpen && wasOpenRef.current) {
      if (restoreFocusOnCloseRef.current) {
        menuButtonRef.current?.focus();
      }
      restoreFocusOnCloseRef.current = false;
    }
    wasOpenRef.current = isMobileMenuOpen;
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismissMobileMenu();
        return;
      }

      if (event.key !== 'Tab' || !drawerRef.current) {
        return;
      }

      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey) {
        if (activeElement === first || !drawerRef.current.contains(activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        activeElement === last ||
        !drawerRef.current.contains(activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    const desktopMediaQuery = window.matchMedia('(min-width: 960px)');
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        restoreFocusOnCloseRef.current = false;
        setOpenPathname(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    desktopMediaQuery.addEventListener('change', handleViewportChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      desktopMediaQuery.removeEventListener('change', handleViewportChange);
    };
  }, [isMobileMenuOpen, dismissMobileMenu]);

  const handleDatasetChange = useCallback(() => {
    if (isCaseDetailPathname(pathname)) {
      router.push(caseListHref);
    }
  }, [pathname, router, caseListHref]);

  return (
    <div className={`${tokens.theme} ${styles.shell}`}>
      <a href="#workspace-main" className={styles.skipLink} tabIndex={isMobileMenuOpen ? -1 : undefined}>
        Skip to main content
      </a>

      <aside
        className={styles.desktopSidebar}
        aria-label="Workspace navigation"
      >
        <div className={styles.sidebarBrandWrap}>
          <Link href="/" className={styles.brandLink}>
            <span className={styles.brandMark} aria-hidden="true">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                focusable="false"
              >
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
                <path d="m7.5 12 2-2 2 2 3-3" />
              </svg>
            </span>
            <span className={styles.brandTextGroup}>
              <span className={styles.brandTitle}>ProcessLens</span>
              <span className={styles.brandTag}>Process analytics</span>
            </span>
          </Link>
        </div>

        <nav aria-label="Primary" className={styles.sidebarNav}>
          <WorkspaceNavGroups pathname={pathname} />
        </nav>

      </aside>

      <div className={styles.workspaceColumn}>
        <header className={styles.header} inert={isMobileMenuOpen}>
          <div className={styles.headerLeft}>
            <button
              ref={menuButtonRef}
              type="button"
              className={styles.menuButton}
              aria-label={
                isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              aria-expanded={isMobileMenuOpen}
              aria-controls={mobileDrawerId}
              onClick={isMobileMenuOpen ? dismissMobileMenu : openMobileMenu}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M4 7h16" />
                <path d="M4 12h16" />
                <path d="M4 17h16" />
              </svg>
            </button>

            <Link href="/" className={styles.mobileBrandLink}>
              <span className={styles.brandMark} aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  focusable="false"
                >
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                  <path d="m7.5 12 2-2 2 2 3-3" />
                </svg>
              </span>
              <span className={styles.mobileBrandTitle}>ProcessLens</span>
            </Link>

            <div className={styles.topBarContext}>
              <span className={styles.topBarTitle}>Workspace</span>
            </div>
          </div>

          <div className={styles.headerRight}>
            {pathname === '/preview/overview' ? (
              <Link href="/" className={styles.liveLink}>Back to workspace</Link>
            ) : <DatasetSelector onDatasetChange={handleDatasetChange} />}
          </div>
        </header>

        {isMobileMenuOpen ? (
          <div className={styles.mobileDrawerHost}>
            <div
              className={styles.backdrop}
              onClick={dismissMobileMenu}
              aria-hidden="true"
            />
            <div
              ref={drawerRef}
              id={mobileDrawerId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={mobileTitleId}
              className={styles.mobileDrawer}
            >
              <div className={styles.mobileDrawerHeader}>
                <span id={mobileTitleId} className={styles.mobileDrawerTitle}>
                  ProcessLens Navigation
                </span>
                <button
                  ref={closeButtonRef}
                  type="button"
                  className={styles.closeButton}
                  aria-label="Close navigation menu"
                  onClick={dismissMobileMenu}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>

              <nav aria-label="Mobile navigation">
                <WorkspaceNavGroups
                  pathname={pathname}
                  onNavigate={handleNavItemClick}
                />
              </nav>
            </div>
          </div>
        ) : null}

        <main id="workspace-main" className={styles.main} tabIndex={-1} inert={isMobileMenuOpen}>
          <div className={styles.mainInner}>
            <div key={pathname ?? 'root'} className={styles.routeStage}>
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
