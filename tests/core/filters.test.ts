import { describe, expect, it } from "vitest";
import {
  caseFilterSchema,
  cohortFilterSchema,
  matchesCaseFilter,
  selectCaseCohort,
} from "../../src/contracts";
import { getFoundationFixture } from "../../src/fixtures/foundation";

describe("authoritative shared cohort predicate", () => {
  it("uses JSON path identity, retaining order and repeated instances", () => {
    const { dataset, snapshot } = getFoundationFixture().value;
    const result = snapshot.cases[0],
      input = dataset.cases[0];
    expect(
      matchesCaseFilter(result, input, {
        variant: JSON.stringify(result.path),
      }),
    ).toBe(true);
    expect(
      matchesCaseFilter(result, input, { variant: result.path.join(" -> ") }),
    ).toBe(false);
    expect(
      matchesCaseFilter(result, input, {
        variant: JSON.stringify([...result.path].reverse()),
      }),
    ).toBe(false);
    expect(
      matchesCaseFilter(result, input, {
        variant: JSON.stringify([...result.path, result.path[0]]),
      }),
    ).toBe(false);
  });
  it("searches only caseId, without searching activities, route, status or flags", () => {
    const { dataset, snapshot } = getFoundationFixture().value;
    const result = snapshot.cases[0],
      input = dataset.cases[0];
    expect(matchesCaseFilter(result, input, { q: "tIm-" })).toBe(true);
    for (const q of ["Request", "Standard", "In progress", "INCOMPLETE"])
      expect(matchesCaseFilter(result, input, { q })).toBe(false);
  });
  it("ANDs exact metadata and status matches without casing or missing-input fallbacks", () => {
    const { dataset, snapshot } = getFoundationFixture().value;
    const result = snapshot.cases[0],
      input = dataset.cases[0];
    const filter = {
      priority: "Normal",
      complexity: "Low",
      channel: "Web",
      site: "Test",
      status: "In progress",
    };
    expect(matchesCaseFilter(result, input, filter)).toBe(true);
    for (const key of [
      "priority",
      "complexity",
      "channel",
      "site",
      "status",
    ] as const) {
      expect(
        matchesCaseFilter(result, input, {
          ...filter,
          [key]: filter[key].toLowerCase(),
        }),
      ).toBe(false);
    }
    expect(matchesCaseFilter(result, undefined, { site: "Test" })).toBe(false);
    expect(
      matchesCaseFilter(result, undefined, { status: "In progress" }),
    ).toBe(true);
  });
  it("selects the complete pre-pagination cohort in code-unit order and preserves its input", () => {
    const { dataset, snapshot } = getFoundationFixture().value;
    const ids = ["a", "Z", "A", "a-10", "a-2", "é"];
    const cases = ids.map((caseId) => ({
      ...structuredClone(snapshot.cases[0]),
      caseId,
    }));
    const inputs = ids.map((caseId) => ({ ...dataset.cases[0], caseId }));
    const before = structuredClone(cases);
    const full = selectCaseCohort(cases, inputs, {});
    expect(full.map((result) => result.caseId)).toEqual([
      "A",
      "Z",
      "a",
      "a-10",
      "a-2",
      "é",
    ]);
    expect(full.length).toBe(6);
    expect(full.slice(0, 2).length).toBe(2);
    full[0].path.push("mutated");
    expect(cases).toEqual(before);
    expect(caseFilterSchema.parse({ pageSize: 2 }).pageSize).toBe(2);
    expect(cohortFilterSchema.safeParse({ pageSize: 2 }).success).toBe(false);
  });
  it("keeps identical case IDs in different datasets isolated by caller-provided input", () => {
    const first = getFoundationFixture().value;
    const second = getFoundationFixture().value;
    second.dataset.cases[0].site = "Elsewhere";
    expect(
      selectCaseCohort(first.snapshot.cases, first.dataset.cases, {
        site: "Test",
      }),
    ).toHaveLength(1);
    expect(
      selectCaseCohort(second.snapshot.cases, second.dataset.cases, {
        site: "Test",
      }),
    ).toHaveLength(0);
  });
});
