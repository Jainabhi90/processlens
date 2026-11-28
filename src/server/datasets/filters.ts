import type { CaseInput, CaseResult } from '../../contracts';
import type { CohortFilter, DatasetFilters } from './types';

export type FilterResult = {
  rows: CaseResult[];
  total: number;
  page: number;
  pageSize: number;
  allMatching: CaseResult[];
};

export function filterCases(
  cases: readonly CaseResult[],
  caseInputs: Map<string, CaseInput> | undefined,
  filters: DatasetFilters
): FilterResult {
  const matching = cases.filter((caseResult) => {
    if (filters.status && caseResult.status.toLowerCase() !== filters.status.toLowerCase()) {
      return false;
    }

    if (filters.priority || filters.complexity || filters.site || filters.channel) {
      const input = caseInputs?.get(caseResult.caseId);
      if (!input) return false;

      if (filters.priority && input.priority.toLowerCase() !== filters.priority.toLowerCase()) {
        return false;
      }
      if (filters.complexity && input.complexity.toLowerCase() !== filters.complexity.toLowerCase()) {
        return false;
      }
      if (filters.site && input.site.toLowerCase() !== filters.site.toLowerCase()) {
        return false;
      }
      if (filters.channel && input.channel.toLowerCase() !== filters.channel.toLowerCase()) {
        return false;
      }
    }

    if (filters.variant) {
      const target = filters.variant.trim();
      const pathStr = caseResult.path.join(' -> ');
      const completedPathStr = caseResult.completedPath.join(' -> ');
      const matchesVariant =
        pathStr === target ||
        completedPathStr === target ||
        pathStr.toLowerCase().includes(target.toLowerCase()) ||
        completedPathStr.toLowerCase().includes(target.toLowerCase());
      if (!matchesVariant) {
        return false;
      }
    }

    if (filters.q) {
      const query = filters.q.trim().toLowerCase();
      const matchId = caseResult.caseId.toLowerCase().includes(query);
      const matchRoute = caseResult.route.toLowerCase().includes(query);
      const matchStatus = caseResult.status.toLowerCase().includes(query);
      const matchActivity = caseResult.activities.some((act) => act.name.toLowerCase().includes(query));
      const matchFlag = caseResult.flags.some((flag) => flag.toLowerCase().includes(query));

      if (!matchId && !matchRoute && !matchStatus && !matchActivity && !matchFlag) {
        return false;
      }
    }

    return true;
  });

  // Deterministic sorting by caseId ascending
  matching.sort((a, b) => a.caseId.localeCompare(b.caseId));

  const total = matching.length;
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  const startIndex = (page - 1) * pageSize;
  const rows = matching.slice(startIndex, startIndex + pageSize);

  return {
    rows,
    total,
    page,
    pageSize,
    allMatching: matching,
  };
}

export function extractCohortFilter(filters: DatasetFilters): CohortFilter {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { page, pageSize, ...cohort } = filters;
  return cohort;
}
