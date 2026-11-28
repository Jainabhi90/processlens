import type { CaseInput, CaseResult, Finding, NormalizedDataset, SOPStep } from '../../contracts';

export type DeepReadonly<T> = T extends ((...args: unknown[]) => unknown) | boolean | number | string | null | undefined
  ? T
  : T extends Array<infer U>
  ? ReadonlyArray<DeepReadonly<U>>
  : T extends Map<infer K, infer V>
  ? ReadonlyMap<DeepReadonly<K>, DeepReadonly<V>>
  : T extends Set<infer M>
  ? ReadonlySet<DeepReadonly<M>>
  : { readonly [K in keyof T]: DeepReadonly<T[K]> };

export const FLAGS = [
  'STANDARD_PATH',
  'APPROVED_ALTERNATIVE',
  'UNAUTHORIZED_ALTERNATIVE',
  'MISSING_MANDATORY',
  'MANDATORY_ORDER_GAP',
  'REQUIRED_STEP_GAP',
  'ORDER_DEVIATION',
  'REPEATED_ACTIVITY',
  'REWORK',
  'UNKNOWN_ROUTE',
  'INCOMPLETE',
  'EVIDENCE_GAP',
] as const;

export type ConformanceFlag = (typeof FLAGS)[number];

export type ConformanceVerdict = 'conforming' | 'control-gap' | 'review' | 'incomplete' | 'unknown';

export type ConformanceResult = {
  caseId: string;
  route: string;
  expectedPath: string[];
  observedPath: string[];
  applicableRuleIds: string[];
  flags: ConformanceFlag[];
  evidenceIds: string[];
  quality: CaseResult['dataQuality'];
  verdict: ConformanceVerdict;
  findings: Finding[];
  limitations: string[];
};

export type RouteSOP = {
  route: string;
  steps: SOPStep[];
  path: string[];
  mandatorySteps: SOPStep[];
  requiredSteps: SOPStep[];
  isStandard: boolean;
};

export type SOPIndex = {
  routes: Map<string, RouteSOP>;
  standardRoute: RouteSOP | null;
  allActivities: Set<string>;
  commonMandatoryActivities: string[];
};

export type RouteClassificationKind =
  | 'exact-standard'
  | 'exact-approved-alternative'
  | 'unauthorized-alternative'
  | 'deviated'
  | 'ambiguous'
  | 'unknown';

export type RouteMatchResult = {
  kind: RouteClassificationKind;
  referenceRoute: RouteSOP | null;
  candidateRoutes: RouteSOP[];
  isAmbiguous: boolean;
  distance: number;
  hasUnknownActivities: boolean;
  unknownActivities: string[];
};

export type ConformanceInput = {
  dataset: DeepReadonly<NormalizedDataset>;
  cases: DeepReadonly<CaseResult[]>;
};

export type CandidateRouteEvaluation = {
  isSafe: boolean;
  isConforming: boolean;
  route: string;
  verdict: ConformanceVerdict;
  flags: ConformanceFlag[];
  reasons: string[];
};

export type CaseEvaluationInput = {
  caseResult: DeepReadonly<CaseResult>;
  caseInput: DeepReadonly<CaseInput> | undefined;
  sopIndex: SOPIndex;
  routeMatch: RouteMatchResult;
  validEventIdSet: ReadonlySet<string>;
  applicablePolicyRules: readonly { rule: string; description: string }[];
};
