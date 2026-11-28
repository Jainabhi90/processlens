export { WorkspaceShell } from './WorkspaceShell';
export type { WorkspaceShellProps } from './WorkspaceShell';
export {
  ConnectedWorkspaceLayout,
  notifyDatasetImported,
} from './ConnectedWorkspaceLayout';
export { DatasetSelector } from './DatasetSelector';
export type { DatasetSelectorProps } from './DatasetSelector';
export {
  WorkspaceDatasetProvider,
  useWorkspaceDataset,
  useOptionalWorkspaceDataset,
} from './DatasetContext';
export type {
  WorkspaceDatasetContextValue,
  WorkspaceDatasetProviderProps,
} from './DatasetContext';
export {
  applyDatasetSelection,
  isCaseDetailPathname,
  resolveNextActiveDatasetId,
} from './datasetState';
export type {
  WorkspaceDatasetConfig,
  WorkspaceDatasetOption,
  WorkspaceDatasetSelectionState,
  WorkspaceDatasetSelectionStatus,
} from './datasetState';
export { NavIcon } from './NavIcon';
export type { NavIconProps } from './NavIcon';
export {
  WORKSPACE_NAV_GROUPS,
  WORKSPACE_NAV_ITEMS,
  isWorkspaceRouteActive,
  normalizeWorkspacePathname,
} from './navItems';
export type {
  WorkspaceNavGroup,
  WorkspaceNavGroupId,
  WorkspaceNavIconName,
  WorkspaceNavItem,
  WorkspaceRouteMatch,
} from './navItems';
