import type { NormalizedDataset, Snapshot } from "../contracts";
import { ENGINE_VERSION, SCHEMA_VERSION } from "../contracts";
const start = Date.UTC(2026, 0, 1, 4, 30);
export const syntheticDataset: NormalizedDataset = {
  datasetId: "synthetic-demo",
  inputHash: "synthetic",
  scenario: "procurement",
  schemaVersion: SCHEMA_VERSION,
  cases: [
    {
      caseId: "SYN-1",
      openedAtMs: start,
      status: "Completed",
      routeAuthorization: "Unknown",
      priority: "Normal",
      complexity: "Low",
      channel: "Web",
      site: "Demo",
    },
  ],
  sop: [
    {
      route: "Standard",
      sequence: 1,
      activity: "Request",
      control: "Required",
    },
  ],
  events: [
    {
      eventId: "SYN-E1",
      caseId: "SYN-1",
      activity: "Request",
      lifecycle: "Start",
      tsMs: start + 60_000,
      actorId: null,
      department: "Demo",
      system: "Demo",
      stepInstance: "SYN-STEP-1",
      sourceRow: 2,
    },
    {
      eventId: "SYN-E2",
      caseId: "SYN-1",
      activity: "Request",
      lifecycle: "Complete",
      tsMs: start + 180_000,
      actorId: null,
      department: "Demo",
      system: "Demo",
      stepInstance: "SYN-STEP-1",
      sourceRow: 3,
    },
  ],
  policies: [],
  employees: [],
  sourceRecords: [],
  issues: [],
};
export const syntheticSnapshot: Snapshot = {
  datasetId: "synthetic-demo",
  inputHash: "synthetic",
  engineVersion: ENGINE_VERSION,
  findings: [],
  cases: [
    {
      caseId: "SYN-1",
      path: ["Request"],
      completedPath: ["Request"],
      status: "Completed",
      elapsedMin: 3,
      elapsedKind: "final",
      route: "Standard",
      flags: [],
      evidenceIds: ["SYN-E1", "SYN-E2"],
      dataQuality: "complete",
      activities: [
        {
          key: "SYN-STEP-1",
          name: "Request",
          startMs: start + 60_000,
          endMs: start + 180_000,
          waitMin: 1,
          processMin: 2,
          startEventId: "SYN-E1",
          endEventId: "SYN-E2",
          flags: [],
        },
      ],
      longestWait: {
        activity: "Request",
        stepKey: "SYN-STEP-1",
        minutes: 1,
        eventIds: ["SYN-E1"],
      },
    },
  ],
};
export function getSyntheticFixture() {
  return {
    label: "Synthetic fixture",
    dataset: structuredClone(syntheticDataset),
    snapshot: structuredClone(syntheticSnapshot),
  };
}
