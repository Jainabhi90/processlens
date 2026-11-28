import type { CaseInput, CaseResult, CohortFilter, DatasetFilters, DeepReadonly } from '../../contracts';
import { selectCaseCohort } from '../../contracts/filters';

export function extractCohortFilter(filters: DatasetFilters): CohortFilter {
  const { status, priority, complexity, site, channel, variant, q } = filters;
  return Object.fromEntries(Object.entries({ status, priority, complexity, site, channel, variant, q }).filter(([, value]) => value !== undefined));
}
export function filterCases(cases: DeepReadonly<CaseResult[]>, inputs: Map<string, DeepReadonly<CaseInput>> | undefined, filters: DatasetFilters) {
  const allMatching = selectCaseCohort(cases, [...(inputs?.values() ?? [])], extractCohortFilter(filters));
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 25;
  return { rows: allMatching.slice((page - 1) * pageSize, page * pageSize), total: allMatching.length, page, pageSize, allMatching };
}
