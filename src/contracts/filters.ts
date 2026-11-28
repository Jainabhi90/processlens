import type { CaseInput, CaseResult } from './index';
import { caseFilterSchema } from './index';
import type { z } from 'zod';

export type DatasetFilters = z.infer<typeof caseFilterSchema>;
export type CohortFilter = Omit<DatasetFilters, 'page' | 'pageSize'>;

export type DeepReadonly<T> = T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

export const CANONICAL_SCHEMA_VERSION = '2';
export const CANONICAL_ENGINE_VERSION = '0.2.0';

/** All callers validate their request with the shared filter schemas first. */
export function matchesCaseFilter(
  result: DeepReadonly<CaseResult>,
  input: DeepReadonly<CaseInput> | undefined,
  filter: Readonly<CohortFilter>,
): boolean {
  if (filter.status !== undefined && result.status !== filter.status) {
    return false;
  }
  for (const key of ['priority', 'complexity', 'site', 'channel'] as const) {
    if (filter[key] !== undefined && input?.[key] !== filter[key]) {
      return false;
    }
  }
  if (
    filter.variant !== undefined &&
    JSON.stringify(result.path) !== filter.variant
  ) {
    return false;
  }
  if (
    filter.q !== undefined &&
    !result.caseId.toLowerCase().includes(filter.q.toLowerCase())
  ) {
    return false;
  }
  return true;
}

/** Stable across machines and locales; localeCompare is deliberately excluded. */
export function compareCaseIds(
  a: { readonly caseId: string },
  b: { readonly caseId: string },
): number {
  return a.caseId < b.caseId ? -1 : a.caseId > b.caseId ? 1 : 0;
}

/** Select the full cohort before pagination. Returned records are defensive copies. */
export function selectCaseCohort(
  cases: DeepReadonly<CaseResult[]>,
  inputs: DeepReadonly<CaseInput[]>,
  filter: Readonly<CohortFilter>,
): CaseResult[] {
  const byId = new Map(inputs.map((input) => [input.caseId, input]));
  return cases
    .filter((result) =>
      matchesCaseFilter(result, byId.get(result.caseId), filter),
    )
    .sort(compareCaseIds)
    .map((result) => structuredClone(result) as CaseResult);
}
