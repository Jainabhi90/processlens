export type WorkspaceNavGroupId = 'workspace' | 'intelligence';

export type WorkspaceRouteMatch = 'exact' | 'prefix';

export type WorkspaceNavIconName =
  | 'overview'
  | 'imports'
  | 'cases'
  | 'compliance'
  | 'benchmark'
  | 'process'
  | 'intelligence'
  | 'simulator'
  | 'replay';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  href: string;
  group: WorkspaceNavGroupId;
  match: WorkspaceRouteMatch;
  icon: WorkspaceNavIconName;
}

export interface WorkspaceNavGroup {
  id: WorkspaceNavGroupId;
  label: string;
}

export const WORKSPACE_NAV_GROUPS: readonly WorkspaceNavGroup[] = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'intelligence', label: 'Intelligence' },
] as const;

export const WORKSPACE_NAV_ITEMS: readonly WorkspaceNavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    href: '/',
    group: 'workspace',
    match: 'exact',
    icon: 'overview',
  },
  {
    id: 'imports',
    label: 'Imports',
    href: '/imports',
    group: 'workspace',
    match: 'prefix',
    icon: 'imports',
  },
  {
    id: 'cases',
    label: 'Cases',
    href: '/cases',
    group: 'workspace',
    match: 'prefix',
    icon: 'cases',
  },
  {
    id: 'compliance',
    label: 'Compliance',
    href: '/compliance',
    group: 'workspace',
    match: 'prefix',
    icon: 'compliance',
  },
  {
    id: 'benchmark',
    label: 'Benchmark',
    href: '/benchmark',
    group: 'workspace',
    match: 'prefix',
    icon: 'benchmark',
  },
  {
    id: 'process',
    label: 'Process Discovery',
    href: '/process',
    group: 'intelligence',
    match: 'prefix',
    icon: 'process',
  },
  {
    id: 'intelligence',
    label: 'Intelligence',
    href: '/intelligence',
    group: 'intelligence',
    match: 'prefix',
    icon: 'intelligence',
  },
  {
    id: 'simulator',
    label: 'Simulator',
    href: '/simulator',
    group: 'intelligence',
    match: 'prefix',
    icon: 'simulator',
  },
  {
    id: 'replay',
    label: 'Replay',
    href: '/replay',
    group: 'intelligence',
    match: 'prefix',
    icon: 'replay',
  },
] as const;

/**
 * Normalizes a URL pathname for deterministic route matching.
 */
export function normalizeWorkspacePathname(pathname: string): string {
  const pathOnly = pathname.split(/[?#]/, 1)[0] ?? '/';
  if (pathOnly.length > 1 && pathOnly.endsWith('/')) {
    return pathOnly.slice(0, -1);
  }
  return pathOnly || '/';
}

/**
 * Determines whether a navigation item should be highlighted for the given pathname.
 * Prefix routes (such as /cases) remain active on nested detail routes (/cases/[caseId]).
 */
export function isWorkspaceRouteActive(
  pathname: string | null | undefined,
  item: Pick<WorkspaceNavItem, 'href' | 'match'>,
): boolean {
  if (!pathname) {
    return false;
  }

  const current = normalizeWorkspacePathname(pathname);
  const target = normalizeWorkspacePathname(item.href);

  if (item.match === 'exact') {
    return current === target;
  }

  return current === target || current.startsWith(`${target}/`);
}
