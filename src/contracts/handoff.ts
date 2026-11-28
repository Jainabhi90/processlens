import { z } from "zod";
import { findingSchema } from './finding';
import type {
  CaseInput,
  CaseResult,
  Event,
  Finding,
  ImportResult,
  Issue,
  NormalizedDataset,
  Snapshot,
  SOPStep,
} from "./index";

export const SCHEMA_VERSION = "2";
export const ENGINE_VERSION = "0.2.0";
export type DeepReadonly<T> = T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;
const filterText = z.string().min(1).max(200);
export const caseFilterSchema = z
  .object({
    status: filterText.optional(),
    priority: filterText.optional(),
    complexity: filterText.optional(),
    site: filterText.optional(),
    channel: filterText.optional(),
    variant: z.string().min(1).max(4096).optional(),
    q: filterText.optional(),
    page: z.coerce.number().int().min(1).max(1000000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();
export type DatasetFilters = z.infer<typeof caseFilterSchema>;
export type CohortFilter = Omit<DatasetFilters, "page" | "pageSize">;
export const cohortFilterSchema = caseFilterSchema
  .omit({ page: true, pageSize: true })
  .strict();
export const scenarioSchema = z.enum([
  "procurement",
  "client-delivery",
  "it-incident",
  "onboarding",
]);
export type Scenario = z.infer<typeof scenarioSchema>;
// Query strings must be decimal integer text. Number('') and Number(null) are
// zero, so unrestricted coercion would turn missing evidence into a timestamp.
export const epochMillisecondsSchema = z.number().int().safe();
const queryTimestampSchema = z.union([
  epochMillisecondsSchema,
  z.string().regex(/^-?\d+$/).transform(Number).pipe(epochMillisecondsSchema),
]);
export const riskQuerySchema = z
  .object({ asOfMs: queryTimestampSchema })
  .strict();
export const replayQuerySchema = z
  .object({ cursor: queryTimestampSchema.optional() })
  .strict();
export const rootCauseQuerySchema = z
  .object({
    minSampleSize: z
      .union([
        z.number().int().positive(),
        z.string().regex(/^[1-9]\d*$/, 'minSampleSize must be a positive integer').transform(Number),
      ])
      .optional(),
    delayThresholdPercentile: z
      .union([
        z.number().min(0).max(100),
        z
          .string()
          .regex(/^(?:100(?:\.0+)?|\d{1,2}(?:\.\d+)?)$/, 'delayThresholdPercentile must be between 0 and 100')
          .transform(Number),
      ])
      .refine((v) => v >= 0 && v <= 100, 'delayThresholdPercentile must be between 0 and 100')
      .optional(),
    explicitDelayThresholdMin: z
      .union([
        z.number().nonnegative(),
        z
          .string()
          .regex(/^\d+(?:\.\d+)?$/, 'explicitDelayThresholdMin must be non-negative')
          .transform(Number),
      ])
      .refine((v) => v >= 0, 'explicitDelayThresholdMin must be non-negative')
      .optional(),
    significanceLevel: z
      .union([
        z.number().gt(0).lt(1),
        z
          .string()
          .regex(/^0?\.\d+$/, 'significanceLevel must be between 0 and 1')
          .transform(Number),
      ])
      .refine((v) => v > 0 && v < 1, 'significanceLevel must be between 0 and 1')
      .optional(),
    status: z.string().optional(),
    priority: z.string().optional(),
    complexity: z.string().optional(),
    site: z.string().optional(),
    channel: z.string().optional(),
    variant: z.string().optional(),
    q: z.string().optional(),
  })
  .strict();
export const exportQuerySchema = cohortFilterSchema.extend({
  format: z.enum(["csv", "json"]).default("json"),
});

export const FLAGS = [
  "STANDARD_PATH",
  "APPROVED_ALTERNATIVE",
  "UNAUTHORIZED_ALTERNATIVE",
  "MISSING_MANDATORY",
  "MANDATORY_ORDER_GAP",
  "REQUIRED_STEP_GAP",
  "ORDER_DEVIATION",
  "REPEATED_ACTIVITY",
  "REWORK",
  "UNKNOWN_ROUTE",
  "INCOMPLETE",
  "EVIDENCE_GAP",
] as const;
export type ConformanceFlag = (typeof FLAGS)[number];
export type ConformanceResult = {
  caseId: string;
  route: string;
  expectedPath: string[];
  observedPath: string[];
  applicableRuleIds: string[];
  flags: ConformanceFlag[];
  evidenceIds: string[];
  quality: CaseResult["dataQuality"];
  verdict: "conforming" | "control-gap" | "review" | "incomplete" | "unknown";
  findings: Finding[];
  limitations: string[];
};
export type DatasetMetadata = {
  datasetId: string;
  name: string;
  inputHash: string;
  scenario: Scenario;
  importedAtMs: number;
  schemaVersion: string;
  engineVersion: string;
  status: "ready" | "partial";
  counts: {
    cases: number;
    events: number;
    completed: number;
    inProgress: number;
    unknown: number;
  };
  health: ImportResult;
};
export type DatasetSnapshot = {
  metadata: DatasetMetadata;
  dataset: NormalizedDataset;
  snapshot: Snapshot;
  conformance: ConformanceResult[];
};
export type CasePage = {
  rows: CaseResult[];
  total: number;
  page: number;
  pageSize: number;
  filter: CohortFilter;
};
export type CaseDetail = {
  result: CaseResult;
  input: CaseInput;
  events: Event[];
  sop: SOPStep[];
  issues: Issue[];
  conformance: ConformanceResult;
};
export type ParseOptions = {
  datasetId: string;
  scenario: Scenario;
  maxUploadBytes: number;
  maxEventRows: number;
  maxExpandedBytes: number;
  maxArchiveEntries: number;
};
export type IngestionOutput = {
  dataset: NormalizedDataset | null;
  report: ImportResult;
};
export type ReconstructionInput = Pick<
  NormalizedDataset,
  "datasetId" | "events" | "cases" | "issues"
>;
export type ConformanceInput = {
  dataset: DeepReadonly<NormalizedDataset>;
  cases: DeepReadonly<CaseResult[]>;
};

// Function types are implementation contracts, not working implementations.
export type IngestWorkbook = (
  bytes: Uint8Array,
  options: Readonly<ParseOptions>,
) => Promise<IngestionOutput>;
export type ValidateDataset = (
  dataset: DeepReadonly<NormalizedDataset>,
) => Issue[];
export type ReconstructCases = (
  input: DeepReadonly<ReconstructionInput>,
) => CaseResult[];
export type EvaluateConformance = (
  input: ConformanceInput,
) => ConformanceResult[];
export type ResolveEvidence = (
  dataset: DeepReadonly<NormalizedDataset>,
  caseId: string,
  eventIds: readonly string[],
) => Event[];
export interface DatasetService {
  importWorkbook(
    bytes: Uint8Array,
    options: { name: string; scenario: Scenario },
  ): Promise<ImportResult>;
  listDatasets(): Promise<DatasetMetadata[]>;
  getDatasetSnapshot(
    datasetId: string,
  ): Promise<DeepReadonly<DatasetSnapshot> | null>;
  listCases(
    datasetId: string,
    filter: DatasetFilters,
  ): Promise<CasePage | null>;
  getCase(datasetId: string, caseId: string): Promise<CaseDetail | null>;
}

export type Statistics = {
  count: number;
  mean: number | null;
  median: number | null;
  p90: number | null;
  max: number | null;
  sum: number | null;
  excludedCount: number;
};
export type Variant = {
  key: string;
  path: string[];
  caseCount: number;
  completedCount: number;
  flags: string[];
  medianElapsed: number | null;
  caseIds: string[];
};
export type GraphNode = {
  id: string;
  activity: string;
  occurrenceCount: number;
  distinctCaseCount: number;
  waitStats: Statistics;
  riskFlags: string[];
};
export type GraphEdge = {
  from: string;
  to: string;
  occurrenceCount: number;
  distinctCaseCount: number;
  caseIds: string[];
};
export type ActivityStatistics = {
  activity: string;
  waiting: Statistics;
  processing: Statistics;
  caseIds: string[];
  stepKeys: string[];
};
export type Analytics = {
  datasetId: string;
  filter: CohortFilter;
  sampleSize: number;
  excludedCount: number;
  units: "minutes";
  counts: {
    cases: number;
    completed: number;
    inProgress: number;
    unknown: number;
    evaluableCompleted: number;
    conformingCompleted: number;
    controlGaps: number;
  };
  elapsed: Statistics;
  variants: Variant[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  activities: ActivityStatistics[];
  findings: Finding[];
};
export type Risk = {
  caseId: string;
  asOfMs: number;
  state: "waiting" | "processing" | "unknown";
  activity: string | null;
  level: "normal" | "watch" | "high" | "unknown";
  elapsedMin: number | null;
  p75: number | null;
  p90: number | null;
  sampleSize: number;
  cohort: string;
  historicalCaseIds: string[];
  eventIds: string[];
  limitations: string[];
};
export type RiskResponse = {
  asOfMs: number;
  trainingCutoffMs: number;
  risks: Risk[];
  findings: Finding[];
  limitations: string[];
};
export type ReplayState = "waiting" | "processing" | "completed" | "unknown";
export type ReplayCase = {
  caseId: string;
  state: ReplayState;
  activities: string[];
  elapsedMin: number | null;
  eventIds: string[];
  limitations: string[];
};
export type ReplaySnapshot = {
  datasetId: string;
  asOfMs: number;
  counts: Record<ReplayState, number>;
  cases: ReplayCase[];
  risks: Risk[];
};
export type ReplayTimelineEntry = {
  tsMs: number;
  kind: "opened" | "Start" | "Complete";
  caseId: string;
  eventId: string | null;
  stepInstance: string | null;
};
export type ReplayTimeline = {
  datasetId: string;
  minMs: number | null;
  maxMs: number | null;
  entries: ReplayTimelineEntry[];
};
const nullableDurationSchema = z.number().finite().nonnegative().nullable();
const nonnegativeCountSchema = z.number().int().safe().nonnegative();
export const riskSchema = z.object({
  caseId: z.string(),
  asOfMs: epochMillisecondsSchema,
  state: z.enum(['waiting', 'processing', 'unknown']),
  activity: z.string().nullable(),
  level: z.enum(['normal', 'watch', 'high', 'unknown']),
  elapsedMin: nullableDurationSchema,
  p75: nullableDurationSchema,
  p90: nullableDurationSchema,
  sampleSize: nonnegativeCountSchema,
  cohort: z.string(),
  historicalCaseIds: z.array(z.string()),
  eventIds: z.array(z.string()),
  limitations: z.array(z.string()),
}).strict() satisfies z.ZodType<Risk>;
export const riskResponseSchema = z.object({
  asOfMs: epochMillisecondsSchema,
  trainingCutoffMs: epochMillisecondsSchema,
  risks: z.array(riskSchema),
  findings: z.array(findingSchema),
  limitations: z.array(z.string()),
}).strict() satisfies z.ZodType<RiskResponse>;
export const replayStateSchema = z.enum(['waiting', 'processing', 'completed', 'unknown']);
export const replayCaseSchema = z.object({
  caseId: z.string(),
  state: replayStateSchema,
  activities: z.array(z.string()),
  elapsedMin: nullableDurationSchema,
  eventIds: z.array(z.string()),
  limitations: z.array(z.string()),
}).strict() satisfies z.ZodType<ReplayCase>;
export const replaySnapshotSchema = z.object({
  datasetId: z.string(),
  asOfMs: epochMillisecondsSchema,
  counts: z.record(replayStateSchema, nonnegativeCountSchema),
  cases: z.array(replayCaseSchema),
  risks: z.array(riskSchema),
}).strict() satisfies z.ZodType<ReplaySnapshot>;
export const replayTimelineEntrySchema = z.object({
  tsMs: epochMillisecondsSchema,
  kind: z.enum(['opened', 'Start', 'Complete']),
  caseId: z.string(),
  eventId: z.string().nullable(),
  stepInstance: z.string().nullable(),
}).strict() satisfies z.ZodType<ReplayTimelineEntry>;
export const replayTimelineSchema = z.object({
  datasetId: z.string(),
  minMs: epochMillisecondsSchema.nullable(),
  maxMs: epochMillisecondsSchema.nullable(),
  entries: z.array(replayTimelineEntrySchema),
}).strict() satisfies z.ZodType<ReplayTimeline>;
export const interventionSchema = z
  .object({
    kind: z.enum(["reduceWait", "reduceRework", "substituteRoute"]),
    activity: z.string().min(1).max(200).optional(),
    fraction: z.number().finite().min(0).max(1),
    eligibleCaseIds: z.array(z.string().min(1).max(200)).max(50000).optional(),
  })
  .strict();
export const simulationRequestSchema = z
  .object({
    interventions: z.array(interventionSchema).min(1).max(10),
    seed: z.number().int().safe().optional(),
    filter: cohortFilterSchema.default({}),
  })
  .strict()
  .superRefine((value, ctx) => {
    value.interventions.forEach((intervention, index) => {
      if (intervention.kind === "reduceWait" && !intervention.activity)
        ctx.addIssue({
          code: "custom",
          path: ["interventions", index, "activity"],
          message: "reduceWait requires an activity.",
        });
    });
  });
export type SimulationRequest = z.infer<typeof simulationRequestSchema>;
export type SimulationMetrics = {
  sampleSize: number;
  elapsed: Statistics;
  totalQueueMin: number | null;
};
export type SimulationResult = {
  baseline: SimulationMetrics;
  projected: SimulationMetrics;
  affectedCaseIds: string[];
  rejectedCaseIds: string[];
  assumptions: string[];
  limitations: string[];
  delta: {
    medianElapsedMin: number | null;
    meanElapsedMin: number | null;
    queueMin: number | null;
  };
};
export type RouteComparison = {
  route: string;
  path: string[];
  caseIds: string[];
  sampleSize: number;
  elapsed: Statistics;
  waiting: Statistics;
  eligible: boolean;
  limitations: string[];
  findings: Finding[];
};
export type AlternativesResult = {
  comparisons: RouteComparison[];
  filter: CohortFilter;
  assumptions: string[];
  limitations: string[];
};
export type BenchmarkRow = {
  dataset_id: string;
  case_id: string;
  case_status: string;
  ordered_path: string[];
  completed_path: string[];
  elapsed_min: number | null;
  elapsed_kind: CaseResult["elapsedKind"];
  longest_wait_activity: string | null;
  longest_wait_min: number | null;
  longest_wait_step: string | null;
  route: string;
  deviation_flags: string[];
  evidence_ids: string[];
  data_quality: CaseResult["dataQuality"];
};
export type BenchmarkExport = {
  rows: BenchmarkRow[];
  metadata: {
    datasetId: string;
    schemaVersion: string;
    engineVersion: string;
    inputHash: string;
    timingPolicy: string;
    filter: CohortFilter;
  };
};
export type BuildBenchmarkExport = (
  input: DeepReadonly<DatasetSnapshot>,
  filter: Readonly<CohortFilter>,
) => BenchmarkExport;
export type SerializeBenchmarkCsv = (
  output: DeepReadonly<BenchmarkExport>,
) => string;
