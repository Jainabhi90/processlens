import type { CaseResult, NormalizedDataset } from '../../contracts';
import { evaluateCase } from './control-checker';
import { complianceGuard } from './guard';
import { isRouteAuthorized, matchRoute } from './route-matcher';
import { parseAndIndexSOP } from './sop-engine';
import type {
  CandidateRouteEvaluation,
  ConformanceFlag,
  ConformanceInput,
  ConformanceResult,
  ConformanceVerdict,
  DeepReadonly,
  RouteClassificationKind,
  RouteMatchResult,
  RouteSOP,
  SOPIndex,
} from './types';
import { FLAGS } from './types';

export {
  FLAGS,
  complianceGuard,
  evaluateCase,
  isRouteAuthorized,
  matchRoute,
  parseAndIndexSOP,
};
export type {
  CandidateRouteEvaluation,
  ConformanceFlag,
  ConformanceInput,
  ConformanceResult,
  ConformanceVerdict,
  DeepReadonly,
  RouteClassificationKind,
  RouteMatchResult,
  RouteSOP,
  SOPIndex,
};

export function evaluateCaseConformance(
  caseResult: DeepReadonly<CaseResult>,
  dataset: DeepReadonly<NormalizedDataset>
): ConformanceResult {
  const sopIndex = parseAndIndexSOP(dataset.sop ?? []);
  const caseInput = (dataset.cases ?? []).find((c) => c.caseId === caseResult.caseId);
  const routeAuthorization = caseInput?.routeAuthorization ?? '';

  const completedPath = caseResult.completedPath ? [...caseResult.completedPath] : [];
  const routeMatch = matchRoute(completedPath, sopIndex, routeAuthorization);

  const validEventIdSet = new Set((dataset.events ?? []).map((e) => e.eventId));

  return evaluateCase({
    caseResult,
    caseInput,
    sopIndex,
    routeMatch,
    validEventIdSet,
    applicablePolicyRules: dataset.policies ?? [],
  });
}

export function evaluateConformance(input: ConformanceInput): ConformanceResult[] {
  const { dataset, cases } = input;
  const sopIndex = parseAndIndexSOP(dataset.sop ?? []);
  const validEventIdSet = new Set((dataset.events ?? []).map((e) => e.eventId));

  // Build caseInput index by caseId for fast O(1) lookup
  const caseInputMap = new Map<string, (typeof dataset.cases)[number]>();
  for (const c of dataset.cases ?? []) {
    caseInputMap.set(c.caseId, c);
  }

  const results: ConformanceResult[] = [];
  for (const cr of cases) {
    const caseInput = caseInputMap.get(cr.caseId);
    const routeAuth = caseInput?.routeAuthorization ?? '';
    const completedPath = cr.completedPath ? [...cr.completedPath] : [];
    const routeMatch = matchRoute(completedPath, sopIndex, routeAuth);

    const result = evaluateCase({
      caseResult: cr,
      caseInput,
      sopIndex,
      routeMatch,
      validEventIdSet,
      applicablePolicyRules: dataset.policies ?? [],
    });
    results.push(result);
  }

  return results;
}
