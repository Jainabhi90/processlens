import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  caseFilterSchema,
  eventSchema,
  importResultSchema,
  simulationRequestSchema,
} from "../../src/contracts";
import { getFoundationFixture } from "../../src/fixtures/foundation";
import { serverConfig } from "../../src/server/config";

describe("foundation handoff", () => {
  it("keeps canonical source evidence resolvable and arithmetic independently reconcilable", () => {
    const { value } = getFoundationFixture();
    const result = value.snapshot.cases[0];
    const ids = new Set(
      value.dataset.events.map((event) => eventSchema.parse(event).eventId),
    );
    expect(result.evidenceIds.every((id) => ids.has(id))).toBe(true);
    expect(
      result.activities.reduce((n, a) => n + a.waitMin! + a.processMin!, 0),
    ).toBe(100);
    expect(result.longestWait).toEqual({
      activity: "Budget review",
      stepKey: "2",
      minutes: 30,
      eventIds: ["T2", "T3"],
    });
    expect(value.metadata.health.counts.rawEvents).toBe(
      value.metadata.health.counts.accepted +
        value.metadata.health.counts.ignored +
        value.metadata.health.counts.quarantined,
    );
  });
  it("returns isolated mutable fixture copies", () => {
    const first = getFoundationFixture();
    first.value.dataset.events.splice(0);
    first.value.snapshot.cases[0].flags.push("test");
    const next = getFoundationFixture();
    expect(next.value.dataset.events).toHaveLength(8);
    expect(next.value.snapshot.cases[0].flags).toEqual(["INCOMPLETE"]);
  });
  it("rejects unsupported filters and bounds simulation without page semantics", () => {
    expect(caseFilterSchema.safeParse({ madeUp: "value" }).success).toBe(false);
    expect(
      simulationRequestSchema.safeParse({
        interventions: [{ kind: "reduceWait", activity: "Any", fraction: 1 }],
        filter: {},
      }).success,
    ).toBe(true);
    expect(
      simulationRequestSchema.safeParse({
        interventions: [{ kind: "reduceWait", fraction: 1.01 }],
      }).success,
    ).toBe(false);
    expect(
      simulationRequestSchema.safeParse({ interventions: [], filter: {} })
        .success,
    ).toBe(false);
    expect(
      simulationRequestSchema.safeParse({
        interventions: [{ kind: "reduceWait", fraction: 0 }],
        filter: { page: 1 },
      }).success,
    ).toBe(false);
  });
  it("enforces resource configuration defaults and hard ceilings", () => {
    expect(serverConfig({}).maxEventRows).toBe(50000);
    expect(serverConfig({}).maxUploadBytes).toBe(10 * 1024 * 1024);
    expect(() => serverConfig({ MAX_EVENT_ROWS: "50001" })).toThrow();
    expect(() => serverConfig({ MAX_EXPANDED_MB: "0" })).toThrow();
  });
  it("rejects misleading import readiness and unreconciled row counts", () => {
    const report = getFoundationFixture().value.metadata.health;
    expect(importResultSchema.safeParse(report).success).toBe(true);
    expect(
      importResultSchema.safeParse({ ...report, datasetId: null }).success,
    ).toBe(false);
    expect(
      importResultSchema.safeParse({
        ...report,
        counts: { ...report.counts, ignored: 1 },
      }).success,
    ).toBe(false);
    expect(
      importResultSchema.safeParse({
        ...report,
        issues: [
          {
            code: "MISSING_SHEET",
            severity: "fatal",
            sheet: "SOP",
            row: null,
            caseId: null,
            eventIds: [],
            message: "Missing SOP",
          },
        ],
      }).success,
    ).toBe(false);
  });
  it("prevents fixture imports in production source paths", () => {
    function inspect(dir: string) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) inspect(path);
        else if (/\.[cm]?[jt]sx?$/.test(entry.name))
          expect(readFileSync(path, "utf8")).not.toMatch(
            /(?:from\s*|import\s*\()['"][^'"]*fixtures\//,
          );
      }
    }
    inspect("src/app");
    inspect("src/server");
    inspect("src/core");
    inspect("src/intelligence");
  });
});
