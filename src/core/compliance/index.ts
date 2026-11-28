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
  const datasetId = dataset.datasetId;
  const sopIndex = parseAndIndexSOP(dataset.sop ?? []);
  const caseInput = (dataset.cases ?? []).find((c) => c.caseId === caseResult.caseId);
  const routeAuthorization = caseInput?.routeAuthorization ?? '';

  const completedPath = caseResult.completedPath ? [...caseResult.completedPath] : [];
  const routeMatch = matchRoute(completedPath, sopIndex, routeAuthorization);

  // Build event ID set belonging strictly to THIS case
  const caseEventIdSet = new Set<string>();
  for (const event of dataset.events ?? []) {
    if (event.caseId === caseResult.caseId) {
      caseEventIdSet.add(event.eventId);
    }
  }

  return evaluateCase({
    datasetId,
    caseResult,
    caseInput,
    sopIndex,
    routeMatch,
    caseEventIdSet,
    applicablePolicyRules: dataset.policies ?? [],
  });
}

export function evaluateConformance(input: ConformanceInput): ConformanceResult[] {
  const { dataset, cases } = input;
  const datasetId = dataset.datasetId;
  const sopIndex = parseAndIndexSOP(dataset.sop ?? []);

  // Build caseInput index by caseId for fast O(1) lookup
  const caseInputMap = new Map<string, (typeof dataset.cases)[number]>();
  for (const c of dataset.cases ?? []) {
    caseInputMap.set(c.caseId, c);
  }

  // Index events by caseId to enforce strict case-scoped evidence authorization
  const caseEventMap = new Map<string, Set<string>>();
  for (const event of dataset.events ?? []) {
    let set = caseEventMap.get(event.caseId);
    if (!set) {
      set = new Set<string>();
      caseEventMap.set(event.caseId, set);
    }
    set.add(event.eventId);
  }

  const results: ConformanceResult[] = [];
  for (const cr of cases) {
    const caseInput = caseInputMap.get(cr.caseId);
    const routeAuth = caseInput?.routeAuthorization ?? '';
    const completedPath = cr.completedPath ? [...cr.completedPath] : [];
    const routeMatch = matchRoute(completedPath, sopIndex, routeAuth);
    const caseEventIdSet = caseEventMap.get(cr.caseId) ?? new Set<string>();

    const result = evaluateCase({
      datasetId,
      caseResult: cr,
      caseInput,
      sopIndex,
      routeMatch,
      caseEventIdSet,
      applicablePolicyRules: dataset.policies ?? [],
    });
    results.push(result);
  }

  return results;
}
