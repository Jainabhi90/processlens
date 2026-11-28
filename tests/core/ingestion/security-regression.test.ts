import { it, expect } from "vitest";
import {
  parseSheetXml,
  relationshipTarget,
} from "../../../src/core/ingestion/parser";
import { isPolicySemanticSupported } from "../../../src/core/ingestion/policies";
import { ingestWorkbook } from "../../../src/core/ingestion";
import { importResultSchema } from "../../../src/contracts";
import ExcelJS from "exceljs";
function validWorkbook() {
  const wb = new ExcelJS.Workbook();
  const sheet = (name: string, rows: unknown[][]) => {
    const ws = wb.addWorksheet(name);
    rows.forEach((row) => ws.addRow(row));
  };
  sheet("Employees", [
    ["actor_id", "department", "role", "site"],
    ["A", "D", "R", "S"],
  ]);
  sheet("Cases", [
    [
      "case_id",
      "priority",
      "complexity",
      "opened_at",
      "status",
      "route_authorization",
      "channel",
      "site",
    ],
    [
      "C",
      "High",
      "Low",
      "2026-01-01 09:00:00",
      "Completed",
      "Standard",
      "Web",
      "S",
    ],
  ]);
  sheet("SOP", [
    ["route", "sequence", "activity", "control"],
    ["Standard", 1, "Act", "Mandatory"],
  ]);
  sheet("Policies", [
    ["rule", "description"],
    [
      "P1",
      "Pair Start and Complete by case_id and step_instance; sort by timestamp.",
    ],
    ["P2", "Wait = start minus prior completion; first wait uses opened_at."],
    ["P3", "Alternative route requires route_authorization=Approved."],
    ["P4", "Incomplete cases are not completed violations."],
    [
      "P5",
      "Repeat approval or rework requires investigation, not automatic violation.",
    ],
  ]);
  sheet("Event_Log", [
    [
      "event_id",
      "case_id",
      "activity",
      "lifecycle",
      "timestamp",
      "actor_id",
      "department",
      "system",
      "step_instance",
    ],
    ["E1", "C", "Act", "Start", "2026-01-01 09:10:00", "A", "D", "ERP", "1"],
    ["E2", "C", "Act", "Complete", "2026-01-01 09:20:00", "A", "D", "ERP", "1"],
  ]);
  return wb;
}
const options = {
  datasetId: "security",
  scenario: "procurement" as const,
  maxUploadBytes: 10485760,
  maxEventRows: 50000,
  maxExpandedBytes: 104857600,
  maxArchiveEntries: 2000,
};
it("strictly rejects malformed namespaces, nesting and unsupported declarations", () => {
  for (const xml of [
    "<worksheet><row></worksheet>",
    "<!DOCTYPE a><worksheet/>",
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><row r="1"><c r="A1"></row></worksheet>',
  ])
    expect(() => parseSheetXml("Event_Log", xml, [])).toThrow();
  expect(() =>
    relationshipTarget("xl/workbook.xml", "../../../outside.xml"),
  ).toThrow();
  expect(() =>
    relationshipTarget("xl/workbook.xml", "https://example.invalid/file"),
  ).toThrow();
});
it("rejects unsupported and contradictory policy descriptions", () => {
  expect(
    isPolicySemanticSupported(
      "P3",
      "Alternative route requires route_authorization=Approved.",
    ),
  ).toBe(true);
  expect(
    isPolicySemanticSupported(
      "P3",
      "Alternative route does not require route_authorization=Approved.",
    ),
  ).toBe(false);
  expect(
    isPolicySemanticSupported(
      "P1",
      "Pair Start and Complete by case_id and step_instance; sort by timestamp. Never pair them.",
    ),
  ).toBe(false);
});
it("rejects formula cached values, external links and 1904 dates through production ingestion", async () => {
  for (const mode of ["formula", "external", "date1904"]) {
    const workbook = validWorkbook();
    if (mode === "formula")
      workbook.getWorksheet("Event_Log")!.getCell("E2").value = {
        formula: "1+1",
        result: 46000.5,
      };
    if (mode === "external")
      workbook.getWorksheet("Event_Log")!.getCell("A2").value = {
        text: "remote",
        hyperlink: "https://example.invalid/remote",
      };
    if (mode === "date1904") workbook.properties.date1904 = true;
    const result = await ingestWorkbook(
      new Uint8Array(await workbook.xlsx.writeBuffer()),
      options,
    );
    expect(result.report.status).toBe("rejected");
    expect(importResultSchema.safeParse(result.report).success).toBe(true);
  }
});
it("reconciles row dispositions on structural rejection", async () => {
  const workbook = validWorkbook();
  workbook.getWorksheet("Cases")!.getCell("A1").value = "wrong";
  const result = await ingestWorkbook(
    new Uint8Array(await workbook.xlsx.writeBuffer()),
    options,
  );
  expect(result.report.status).toBe("rejected");
  expect(result.report.counts.rawEvents).toBe(2);
  expect(importResultSchema.safeParse(result.report).success).toBe(true);
});
