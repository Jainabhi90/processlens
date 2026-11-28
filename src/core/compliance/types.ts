import type {
  CaseInput,
  CaseResult,
  ConformanceFlag,
  ConformanceResult,
  DeepReadonly,
  NormalizedDataset,
  SOPStep,
} from '../../contracts';

export { FLAGS } from '../../contracts';
export type {
  ConformanceFlag,
  ConformanceResult,
  DeepReadonly,
};

export type ConformanceVerdict = 'conforming' | 'control-gap' | 'review' | 'incomplete' | 'unknown';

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
  datasetId: string;
  caseResult: DeepReadonly<CaseResult>;
  caseInput: DeepReadonly<CaseInput> | undefined;
  sopIndex: SOPIndex;
  routeMatch: RouteMatchResult;
  caseEventIdSet: ReadonlySet<string>;
  applicablePolicyRules: readonly { rule: string; description: string }[];
};
