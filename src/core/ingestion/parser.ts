import path from "node:path";
import type { Issue } from "../../contracts";
import { readXml, attribute } from "./xml";
export interface ParsedRow {
  rowNum: number;
  rawValues: Record<string, string | number | boolean | null>;
}
export interface ParsedSheet {
  name: string;
  headerMap: Map<string, string>;
  rawHeaders: string[];
  rows: ParsedRow[];
}
export interface WorkbookStructure {
  sheets: Map<string, ParsedSheet>;
  sheetOrder: string[];
  issues: Issue[];
}
const SHEET_NS = new Set([
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  "http://purl.oclc.org/ooxml/spreadsheetml/main",
]);
export function unescapeXml(text: string): string {
  let value = "";
  readXml("<v>" + text + "</v>", {
    text: (t) => {
      value += t;
    },
  });
  return value;
}
export function normalizeHeaderName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}
export function relationshipTarget(owner: string, target: string): string {
  if (
    !target ||
    /[\\\x00-\x20?#%]/.test(target) ||
    /^[a-z][a-z0-9+.-]*:/i.test(target) ||
    target.startsWith("//")
  )
    throw new Error("Unsafe relationship target.");
  const normalized = path.posix.normalize(
    target.startsWith("/")
      ? target.slice(1)
      : path.posix.join(path.posix.dirname(owner), target),
  );
  if (
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized.startsWith("/")
  )
    throw new Error("Relationship escapes package.");
  return normalized;
}
export function parseSharedStrings(xml?: string): string[] {
  if (!xml) return [];
  const result: string[] = [];
  let inString = false,
    inText = false,
    value = "";
  readXml(xml, {
    open: (tag) => {
      if (tag.local === "si") {
        inString = true;
        value = "";
      }
      if (tag.local === "t" && inString) inText = true;
    },
    text: (t) => {
      if (inText) value += t;
    },
    close: (tag) => {
      if (tag.local === "t") inText = false;
      if (tag.local === "si") {
        result.push(value);
        inString = false;
      }
    },
  });
  return result;
}
export function parseSheetXml(
  sheetName: string,
  xml: string,
  strings: string[],
  maxRows = 50000,
): { sheet: ParsedSheet; sheetIssues: Issue[] } {
  const sheet: ParsedSheet = {
    name: sheetName,
    headerMap: new Map(),
    rawHeaders: [],
    rows: [],
  };
  const issues: Issue[] = [];
  const fatal = (code: string, message: string, row: number | null = null) =>
    issues.push({
      code,
      severity: "fatal",
      sheet: sheetName,
      row,
      caseId: null,
      eventIds: [],
      message,
    });
  let row = 0,
    rowCount = 0,
    cell = "",
    type = "",
    value = "",
    inValue = false,
    inText = false,
    root = false;
  let values: Record<string, string | number | boolean | null> = {};
  const rows = new Set<number>(),
    cells = new Set<string>();
  readXml(xml, {
    open: (tag) => {
      if (!root) {
        root = true;
        if (tag.local !== "worksheet" || !SHEET_NS.has(tag.uri))
          throw new Error("Unsupported worksheet namespace.");
      }
      if (["row", "c", "v", "t", "f"].includes(tag.local) && !SHEET_NS.has(tag.uri)) throw new Error("Unsupported worksheet element namespace.");
      if (tag.local === "row") {
        row = Number(attribute(tag, "r"));
        if (!Number.isSafeInteger(row) || row < 1 || rows.has(row))
          throw new Error("Invalid or duplicate worksheet row.");
        rows.add(row);
        values = {};
        cells.clear();
        if (++rowCount > maxRows + 1) throw new Error("ROW_LIMIT_EXCEEDED");
      }
      if (tag.local === "c") {
        const ref = attribute(tag, "r") ?? "";
        const match = /^([A-Z]{1,3})([1-9]\d*)$/.exec(ref);
        if (!match || Number(match[2]) !== row || cells.has(ref))
          throw new Error("Invalid or duplicate cell reference.");
        cells.add(ref);
        cell = match[1];
        type = attribute(tag, "t") ?? "";
        value = "";
      }
      if (tag.local === "f") throw new Error("FORMULA_CELL");
      if (tag.local === "v") inValue = true;
      if (tag.local === "t") inText = true;
    },
    text: (text) => {
      if (inValue || inText) value += text;
    },
    close: (tag) => {
      if (tag.local === "v") inValue = false;
      if (tag.local === "t") inText = false;
      if (tag.local === "c") {
        let v: string | number | boolean | null = value;
        if (type === "s") {
          if (!/^\d+$/.test(value) || strings[Number(value)] === undefined)
            throw new Error("Invalid shared-string reference.");
          v = strings[Number(value)];
        } else if (type === "b") {
          if (value !== "0" && value !== "1")
            throw new Error("Invalid boolean cell.");
          v = value === "1";
        } else if (type === "e")
          throw new Error("Workbook error cell is unsupported.");
        else if (value === "") v = null;
        else if (!type || type === "n") {
          v = Number(value);
          if (!Number.isFinite(v)) throw new Error("Invalid numeric cell.");
        }
        values[cell] = v;
      }
      if (tag.local === "row") {
        if (row === 1) {
          const seen = new Set<string>();
          for (const [column, v] of Object.entries(values)) {
            if (v === null || String(v).trim() === "") continue;
            const raw = String(v).trim(),
              name = normalizeHeaderName(raw);
            if (seen.has(name)) fatal("BAD_HEADER", "Duplicate header.", 1);
            seen.add(name);
            sheet.rawHeaders.push(raw);
            sheet.headerMap.set(column, name);
          }
        } else {
          const raw: ParsedRow["rawValues"] = {};
          for (const [column, name] of sheet.headerMap)
            raw[name] = values[column] ?? null;
          if (Object.values(raw).some((v) => v !== null && v !== ""))
            sheet.rows.push({ rowNum: row, rawValues: raw });
        }
      }
    },
  });
  if (!rows.has(1)) fatal("BAD_HEADER", "Missing header row.", 1);
  return { sheet, sheetIssues: issues };
}
export function parseWorkbookStructure(
  entries: Map<string, string>,
  maxEventRows = 50000,
): WorkbookStructure {
  const result: WorkbookStructure = {
    sheets: new Map(),
    sheetOrder: [],
    issues: [],
  };
  const fatal = (message: string, code = "MALFORMED_XML") =>
    result.issues.push({
      code,
      severity: "fatal",
      sheet: "Workbook",
      row: null,
      caseId: null,
      eventIds: [],
      message,
    });
  try {
    const xml = entries.get("xl/workbook.xml"),
      relsXml = entries.get("xl/_rels/workbook.xml.rels");
    if (!xml || !relsXml || !entries.has("[Content_Types].xml") || !entries.has("_rels/.rels")) {
      fatal("Missing workbook structure.", "MISSING_SHEET");
      return result;
    }
    const rels = new Map<string, string>();
    readXml(relsXml, {
      open: (tag) => {
        if (tag.local !== "Relationship") return;
        const id = attribute(tag, "Id"),
          target = attribute(tag, "Target");
        if (!id || !target || rels.has(id))
          throw new Error("Invalid or duplicate relationship.");
        if ((attribute(tag, "TargetMode") ?? "").toLowerCase() === "external")
          throw new Error("External relationship.");
        rels.set(id, relationshipTarget("xl/workbook.xml", target));
      },
    });
    const strings = parseSharedStrings(entries.get("xl/sharedStrings.xml"));
    const seen = new Set<string>(),
      ids = new Set<string>(),
      targets = new Set<string>();
    readXml(xml, {
      open: (tag) => {
        if (tag.local === "workbook" && !SHEET_NS.has(tag.uri))
          throw new Error("Unsupported workbook namespace.");
        if (
          tag.local === "workbookPr" &&
          ["1", "true"].includes(attribute(tag, "date1904") ?? "")
        )
          throw new Error("Unsupported workbook date system.");
        if (tag.local !== "sheet") return;
        const name = attribute(tag, "name");
        const id = Object.values(tag.attributes).find(
          (a) => a.local === "id" && a.uri.includes("relationships"),
        )?.value;
        if (!name || !id || seen.has(name.toLowerCase()) || ids.has(id))
          throw new Error("Duplicate or invalid sheet declaration.");
        seen.add(name.toLowerCase());
        ids.add(id);
        const target = rels.get(id);
        if (!target || !entries.has(target) || targets.has(target))
          throw new Error("Missing or duplicate worksheet part.");
        targets.add(target);
        result.sheetOrder.push(name);
        const parsed = parseSheetXml(
          name,
          entries.get(target)!,
          strings,
          name.toLowerCase().replace(/[\s_-]/g, "") === "eventlog"
            ? maxEventRows
            : 50000,
        );
        result.sheets.set(name, parsed.sheet);
        result.issues.push(...parsed.sheetIssues);
      },
    });
  } catch (error) {
    fatal(
      error instanceof Error ? error.message : "Invalid workbook.",
      String(error).includes("ROW_LIMIT_EXCEEDED")
        ? "ROW_LIMIT_EXCEEDED"
        : "MALFORMED_XML",
    );
  }
  return result;
}
