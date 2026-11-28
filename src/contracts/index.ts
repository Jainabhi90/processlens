import { z } from "zod";
const id = z.string().min(1);
const timestamp = z.number().int().safe();
export const eventSchema = z.object({
  eventId: id,
  caseId: id,
  activity: id,
  lifecycle: z.enum(["Start", "Complete"]),
  tsMs: timestamp,
  actorId: id.nullable(),
  department: z.string(),
  system: z.string(),
  stepInstance: id,
  sourceRow: z.number().int().positive(),
});
export const caseInputSchema = z.object({
  caseId: id,
  openedAtMs: timestamp.nullable(),
  status: z.enum(["Completed", "In progress", "Unknown"]),
  routeAuthorization: z.string(),
  priority: z.string(),
  complexity: z.string(),
  channel: z.string(),
  site: z.string(),
});
export const sopStepSchema = z.object({
  route: id,
  sequence: z.number().int().positive(),
  activity: id,
  control: z.enum(["Required", "Mandatory"]),
});
export type Event = z.infer<typeof eventSchema>;
export type CaseInput = z.infer<typeof caseInputSchema>;
export type SOPStep = z.infer<typeof sopStepSchema>;
export type Activity = {
  key: string;
  name: string;
  startMs: number | null;
  endMs: number | null;
  waitMin: number | null;
  processMin: number | null;
  startEventId: string | null;
  endEventId: string | null;
  flags: string[];
};
export type CaseResult = {
  caseId: string;
  path: string[];
  completedPath: string[];
  activities: Activity[];
  status: string;
  elapsedMin: number | null;
  elapsedKind: "final" | "observed" | "unknown";
  longestWait: {
    activity: string;
    stepKey: string;
    minutes: number;
    eventIds: string[];
  } | null;
  route: string;
  flags: string[];
  evidenceIds: string[];
  dataQuality: "complete" | "partial" | "invalid";
};
export type Finding = {
  id: string;
  datasetId: string;
  kind: "observation" | "hypothesis" | "projection";
  title: string;
  value: number | string | null;
  unit?: string;
  sampleSize: number;
  method: string;
  filter: Record<string, unknown>;
  caseIds: string[];
  eventIds: string[];
  ruleIds: string[];
  limitations: string[];
  recommendation: string;
  quality: "complete" | "partial" | "unknown";
  code?: string;
  caseId?: string;
  message?: string;
  evidenceIds?: string[];
};
export const issueSchema = z.object({
  code: id,
  severity: z.enum(["fatal", "warning"]),
  sheet: id,
  row: z.number().int().positive().nullable(),
  caseId: id.nullable(),
  eventIds: z.array(id),
  message: id,
});
export type Issue = z.infer<typeof issueSchema>;
export type ImportIssue = Issue;
export type Employee = {
  actorId: string;
  department: string;
  role: string;
  site: string;
};
export type SourceRecord = {
  sheet: string;
  row: number;
  values: Record<string, string | number | boolean | null>;
  disposition: "accepted" | "ignored" | "quarantined";
};
export type NormalizedDataset = {
  datasetId: string;
  inputHash: string;
  scenario: string;
  schemaVersion: string;
  events: Event[];
  cases: CaseInput[];
  sop: SOPStep[];
  policies: { rule: string; description: string }[];
  employees: Employee[];
  sourceRecords: SourceRecord[];
  issues: Issue[];
};
const count = z.number().int().nonnegative();
export const importResultSchema = z
  .object({
    datasetId: id.nullable(),
    status: z.enum(["ready", "partial", "rejected"]),
    counts: z.object({
      rawEvents: count,
      accepted: count,
      ignored: count,
      quarantined: count,
      cases: count,
    }),
    issues: z.array(issueSchema),
  })
  .superRefine((value, ctx) => {
    if (
      value.counts.rawEvents !==
      value.counts.accepted + value.counts.ignored + value.counts.quarantined
    )
      ctx.addIssue({
        code: "custom",
        message: "Event disposition counts must reconcile.",
      });
    if ((value.status === "rejected") !== (value.datasetId === null))
      ctx.addIssue({
        code: "custom",
        message: "Only rejected imports have no dataset ID.",
      });
    if (
      value.status !== "rejected" &&
      value.issues.some((issue) => issue.severity === "fatal")
    )
      ctx.addIssue({
        code: "custom",
        message: "Fatal issues cannot produce an accepted import.",
      });
  });
export type ImportResult = z.infer<typeof importResultSchema>;
export type Meta = {
  datasetId: string | null;
  schemaVersion: string;
  engineVersion: string;
  filter?: Record<string, string | number>;
};
export type ApiResult<T> = { data: T; meta: Meta };
export type ApiError = {
  error: { code: string; message: string; details?: unknown };
};
export type Snapshot = {
  datasetId: string;
  inputHash: string;
  engineVersion: string;
  cases: CaseResult[];
  findings: Finding[];
};
export const simulationSchema = z.object({
  activity: id,
  fraction: z.number().min(0).max(1),
});
export type SimulationInput = z.infer<typeof simulationSchema>;
export * from "./handoff";
export {
  matchesCaseFilter,
  compareCaseIds,
  selectCaseCohort,
  CANONICAL_SCHEMA_VERSION,
  CANONICAL_ENGINE_VERSION,
} from "./filters";
