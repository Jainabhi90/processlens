import { it, expect } from "vitest";
import {
  reconstructCases,
  reconstructCase,
} from "../../../src/core/reconstruction";
import type { ReconstructCases } from "../../../src/contracts";
import { getFoundationFixture } from "../../../src/fixtures/foundation";
const engine: ReconstructCases = reconstructCases;
it("implements canonical input and independent prefix timing without mutating sources", () => {
  const { dataset } = getFoundationFixture().value;
  const before = structuredClone(dataset);
  const result = engine(dataset)[0];
  expect(result.elapsedMin).toBe(100);
  expect(result.elapsedKind).toBe("observed");
  expect(result.dataQuality).toBe("complete");
  expect(result.longestWait?.minutes).toBe(30);
  expect(dataset).toEqual(before);
});
it("propagates quarantine while keeping harmless actor metadata separate", () => {
  const { dataset } = getFoundationFixture().value;
  dataset.issues.push({
    code: "DUPLICATE_CONFLICT",
    severity: "warning",
    sheet: "Event_Log",
    row: 2,
    caseId: "TIM-1",
    eventIds: ["T1"],
    message: "conflict",
  });
  expect(engine(dataset)[0].flags).toContain("EVIDENCE_GAP");
  dataset.issues[0].code = "UNKNOWN_ACTOR";
  expect(engine(dataset)[0].dataQuality).toBe("complete");
});
it("scopes case evidence and rejects invalid previous completion anchors", () => {
  const { dataset } = getFoundationFixture().value;
  dataset.events.push({
    ...dataset.events[0],
    caseId: "OTHER",
    eventId: "FOREIGN",
  });
  expect(
    reconstructCase(dataset.cases[0], dataset.events).evidenceIds,
  ).not.toContain("FOREIGN");
  dataset.events[1].tsMs = dataset.events[0].tsMs - 1;
  const result = engine(dataset)[0];
  expect(result.activities[0].processMin).toBeNull();
  expect(result.activities[1].waitMin).toBeNull();
  expect(result.completedPath).not.toContain("Request");
});
