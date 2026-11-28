import { isPolicySemanticSupported } from "./policies";
/**
 * Workbook Normalizer and Data Validation for ProcessLens.
 *
 * Requirements (P0-01, P0-02, P0-03):
 * - Mapping official and compatible sheet/header names to canonical contracts.
 * - Strict count reconciliation on both success and structural rejection:
 *     rawEvents = accepted + ignored + quarantined
 * - Truthful disposition recording without fabricating counts when uninspected.
 * - Explicit supported policy semantics validation; rejects contradictory/negated descriptions.
 * - Audit duplicate case identities and empty case/SOP/policy identities.
 * - Conflicting duplicate propagation tracking affected case reliability.
 * - Preservation of source sheet, row numbers, and raw field values for provenance.
 */

import type {
  CaseInput,
  Employee,
  Event,
  ImportResult,
  Issue,
  NormalizedDataset,
  SOPStep,
  SourceRecord,
} from "../../contracts";
import type { ParseOptions } from "../../contracts/handoff";
import { parseTimestampToEpochMs } from "./datetime";
import type { ParsedSheet, WorkbookStructure } from "./parser";

export interface NormalizationOutput {
  dataset: NormalizedDataset | null;
  report: ImportResult;
}

const REQUIRED_SHEETS = [
  "Cases",
  "Event_Log",
  "SOP",
  "Policies",
  "Employees",
] as const;

const REQUIRED_HEADERS: Record<string, string[]> = {
  Employees: ["actor_id", "department", "role", "site"],
  Cases: [
    "case_id",
    "priority",
    "complexity",
    "opened_at",
    "status",
    "route_authorization",
    "channel",
    "site",
  ],
  Event_Log: [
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
  SOP: ["route", "sequence", "activity", "control"],
  Policies: ["rule", "description"],
};

function findSheetCaseInsensitive(
  sheets: Map<string, ParsedSheet>,
  targetName: string,
): ParsedSheet | undefined {
  const normalizedTarget = targetName.toLowerCase().replace(/[\s_-]+/g, "");
  for (const [name, sheet] of sheets.entries()) {
    const normalizedName = name.toLowerCase().replace(/[\s_-]+/g, "");
    if (normalizedName === normalizedTarget) {
      return sheet;
    }
  }
  return undefined;
}

/**
 * Validates whether a policy description strictly matches official supported semantics,
 * rejecting ambiguous, contradictory, or subverted semantics.
 */

export function normalizeAndValidateWorkbook(
  structure: WorkbookStructure,
  inputHash: string,
  options: Readonly<ParseOptions>,
): NormalizationOutput {
  const issues: Issue[] = [...structure.issues];
  const maxEventRows = options.maxEventRows || 50_000;
  const sourceRecords: SourceRecord[] = [];

  // 1. Check required sheets
  for (const reqSheet of REQUIRED_SHEETS) {
    const found = findSheetCaseInsensitive(structure.sheets, reqSheet);
    if (!found) {
      issues.push({
        code: "MISSING_SHEET",
        severity: "fatal",
        sheet: reqSheet,
        row: null,
        caseId: null,
        eventIds: [],
        message: `Required sheet "${reqSheet}" is missing from workbook.`,
      });
    }
  }

  // 2. Check required headers on each sheet
  for (const reqSheet of REQUIRED_SHEETS) {
    const sheet = findSheetCaseInsensitive(structure.sheets, reqSheet);
    if (!sheet) continue;

    const expectedCols = REQUIRED_HEADERS[reqSheet] || [];
    const existingCols = new Set(Array.from(sheet.headerMap.values()));

    for (const expCol of expectedCols) {
      if (!existingCols.has(expCol)) {
        issues.push({
          code: "BAD_HEADER",
          severity: "fatal",
          sheet: sheet.name,
          row: 1,
          caseId: null,
          eventIds: [],
          message: `Required column "${expCol}" is missing from sheet "${sheet.name}".`,
        });
      }
    }
  }

  // If fatal structural issues exist before record processing, return truthful reconciled rejection
  if (issues.some((i) => i.severity === "fatal")) {
    const eventSheet = findSheetCaseInsensitive(structure.sheets, "Event_Log");
    const rawEvents = eventSheet ? eventSheet.rows.length : 0;
    // On structural rejection with known event rows, all inspected rows are quarantined
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: "rejected",
        counts: {
          rawEvents,
          accepted: 0,
          ignored: 0,
          quarantined: rawEvents,
          cases: 0,
        },
        issues,
      },
    };
  }

  // Retrieve sheets
  const employeesSheet = findSheetCaseInsensitive(
    structure.sheets,
    "Employees",
  )!;
  const casesSheet = findSheetCaseInsensitive(structure.sheets, "Cases")!;
  const sopSheet = findSheetCaseInsensitive(structure.sheets, "SOP")!;
  const policiesSheet = findSheetCaseInsensitive(structure.sheets, "Policies")!;
  const eventLogSheet = findSheetCaseInsensitive(
    structure.sheets,
    "Event_Log",
  )!;

  // 3. Process Employees
  const employees: Employee[] = [];
  const knownActors = new Set<string>();

  for (const row of employeesSheet.rows) {
    const actorId = String(row.rawValues["actor_id"] ?? "").trim();
    const department = String(row.rawValues["department"] ?? "").trim();
    const role = String(row.rawValues["role"] ?? "").trim();
    const site = String(row.rawValues["site"] ?? "").trim();

    sourceRecords.push({
      sheet: employeesSheet.name,
      row: row.rowNum,
      values: row.rawValues,
      disposition: "accepted",
    });

    if (actorId) {
      knownActors.add(actorId);
      employees.push({ actorId, department, role, site });
    }
  }

  // 4. Process Cases
  const cases: CaseInput[] = [];
  const knownCaseIds = new Set<string>();

  for (const row of casesSheet.rows) {
    const caseId = String(row.rawValues["case_id"] ?? "").trim();
    const priority = String(row.rawValues["priority"] ?? "").trim();
    const complexity = String(row.rawValues["complexity"] ?? "").trim();
    const rawStatus = String(row.rawValues["status"] ?? "").trim();
    const routeAuthorization = String(
      row.rawValues["route_authorization"] ?? "",
    ).trim();
    const channel = String(row.rawValues["channel"] ?? "").trim();
    const site = String(row.rawValues["site"] ?? "").trim();
    const openedAtRaw = row.rawValues["opened_at"];

    sourceRecords.push({
      sheet: casesSheet.name,
      row: row.rowNum,
      values: row.rawValues,
      disposition: "accepted",
    });

    if (!caseId) {
      issues.push({
        code: "INVALID_CASE_ID",
        severity: "fatal",
        sheet: casesSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `Empty case_id on row ${row.rowNum} of Cases sheet.`,
      });
      continue;
    }

    if (knownCaseIds.has(caseId)) {
      issues.push({
        code: "DUPLICATE_CASE",
        severity: "fatal",
        sheet: casesSheet.name,
        row: row.rowNum,
        caseId,
        eventIds: [],
        message: `Duplicate case_id "${caseId}" in Cases sheet.`,
      });
    }
    knownCaseIds.add(caseId);

    let openedAtMs: number | null = null;
    if (
      openedAtRaw !== null &&
      openedAtRaw !== undefined &&
      openedAtRaw !== ""
    ) {
      const tsRes = parseTimestampToEpochMs(openedAtRaw);
      if (tsRes.success) {
        openedAtMs = tsRes.epochMs;
      } else {
        issues.push({
          code: "INVALID_TIMESTAMP",
          severity: "warning",
          sheet: casesSheet.name,
          row: row.rowNum,
          caseId,
          eventIds: [],
          message: `Invalid opened_at timestamp for case "${caseId}": ${tsRes.error}`,
        });
      }
    }

    // Status mapping to enum ('Completed' | 'In progress' | 'Unknown')
    let status: "Completed" | "In progress" | "Unknown" = "Unknown";
    const lowerStatus = rawStatus.toLowerCase();
    if (lowerStatus === "completed") {
      status = "Completed";
    } else if (lowerStatus === "in progress" || lowerStatus === "inprogress") {
      status = "In progress";
    }

    cases.push({
      caseId,
      openedAtMs,
      status,
      routeAuthorization,
      priority,
      complexity,
      channel,
      site,
    });
  }

  // 5. Process SOP
  const sop: SOPStep[] = [];
  const knownActivities = new Set<string>();
  const routeSequences = new Map<string, Set<number>>();

  for (const row of sopSheet.rows) {
    const route = String(row.rawValues["route"] ?? "").trim();
    const seqRaw = row.rawValues["sequence"];
    const activity = String(row.rawValues["activity"] ?? "").trim();
    const controlRaw = String(row.rawValues["control"] ?? "").trim();

    sourceRecords.push({
      sheet: sopSheet.name,
      row: row.rowNum,
      values: row.rawValues,
      disposition: "accepted",
    });

    if (!route || !activity) {
      issues.push({
        code: "INVALID_SOP",
        severity: "fatal",
        sheet: sopSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `SOP route and activity cannot be empty on row ${row.rowNum}.`,
      });
      continue;
    }

    const seqNum = Number(seqRaw);
    if (!Number.isInteger(seqNum) || seqNum <= 0) {
      issues.push({
        code: "INVALID_SOP",
        severity: "fatal",
        sheet: sopSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `SOP sequence must be a positive integer: "${seqRaw}" on route "${route}".`,
      });
      continue;
    }

    let control: "Required" | "Mandatory";
    const lowerControl = controlRaw.toLowerCase();
    if (lowerControl === "mandatory") {
      control = "Mandatory";
    } else if (lowerControl === "required") {
      control = "Required";
    } else {
      issues.push({
        code: "INVALID_SOP",
        severity: "fatal",
        sheet: sopSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `Invalid SOP control type: "${controlRaw}". Expected "Required" or "Mandatory".`,
      });
      continue;
    }

    if (!routeSequences.has(route)) {
      routeSequences.set(route, new Set());
    }
    const seqSet = routeSequences.get(route)!;
    if (seqSet.has(seqNum)) {
      issues.push({
        code: "INVALID_SOP",
        severity: "fatal",
        sheet: sopSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `Duplicate sequence number ${seqNum} on route "${route}".`,
      });
    }
    seqSet.add(seqNum);

    knownActivities.add(activity);
    sop.push({ route, sequence: seqNum, activity, control });
  }

  if (sop.length === 0) {
    issues.push({
      code: "INVALID_SOP",
      severity: "fatal",
      sheet: sopSheet.name,
      row: null,
      caseId: null,
      eventIds: [],
      message: "SOP sheet contains no valid steps.",
    });
  }

  // 6. Process Policies
  const policies: { rule: string; description: string }[] = [];

  for (const row of policiesSheet.rows) {
    const rule = String(row.rawValues["rule"] ?? "").trim();
    const description = String(row.rawValues["description"] ?? "").trim();

    sourceRecords.push({
      sheet: policiesSheet.name,
      row: row.rowNum,
      values: row.rawValues,
      disposition: "accepted",
    });

    if (!rule || !description) {
      issues.push({
        code: "UNSUPPORTED_POLICY",
        severity: "fatal",
        sheet: policiesSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `Empty policy rule or description on row ${row.rowNum}.`,
      });
      continue;
    }

    if (!isPolicySemanticSupported(rule, description)) {
      issues.push({
        code: "UNSUPPORTED_POLICY",
        severity: "fatal",
        sheet: policiesSheet.name,
        row: row.rowNum,
        caseId: null,
        eventIds: [],
        message: `Policy rule "${rule}" has unsupported or contradictory semantics: "${description}"`,
      });
    }
    policies.push({ rule, description });
  }

  if (policies.length === 0) {
    issues.push({
      code: "UNSUPPORTED_POLICY",
      severity: "fatal",
      sheet: policiesSheet.name,
      row: null,
      caseId: null,
      eventIds: [],
      message: "Policies sheet contains no policy entries.",
    });
  }

  // Check if any fatal issues arose during SOP / Policies check
  if (issues.some((i) => i.severity === "fatal")) {
    const rawEvents = eventLogSheet.rows.length;
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: "rejected",
        counts: {
          rawEvents,
          accepted: 0,
          ignored: 0,
          quarantined: rawEvents,
          cases: cases.length,
        },
        issues,
      },
    };
  }

  // 7. Process Event_Log
  const rawEventsCount = eventLogSheet.rows.length;

  if (rawEventsCount > maxEventRows) {
    issues.push({
      code: "ROW_LIMIT_EXCEEDED",
      severity: "fatal",
      sheet: eventLogSheet.name,
      row: null,
      caseId: null,
      eventIds: [],
      message: `Event row count ${rawEventsCount} exceeds configured limit of ${maxEventRows}.`,
    });
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: "rejected",
        counts: {
          rawEvents: rawEventsCount,
          accepted: 0,
          ignored: 0,
          quarantined: rawEventsCount,
          cases: cases.length,
        },
        issues,
      },
    };
  }

  interface EventCandidate {
    event: Event;
    rawValues: Record<string, string | number | boolean | null>;
    sourceRow: number;
    rawRowIndex: number;
  }

  const acceptedCandidates: EventCandidate[] = [];
  const eventIdMap = new Map<string, EventCandidate[]>(); // eventId -> occurrences

  let acceptedCount = 0;
  let ignoredCount = 0;
  let quarantinedCount = 0;

  for (let idx = 0; idx < eventLogSheet.rows.length; idx++) {
    const row = eventLogSheet.rows[idx];
    const raw = row.rawValues;
    const sourceRow = row.rowNum;

    const eventId = String(raw["event_id"] ?? "").trim();
    const caseId = String(raw["case_id"] ?? "").trim();
    const activity = String(raw["activity"] ?? "").trim();
    const rawLifecycle = String(raw["lifecycle"] ?? "").trim();
    const rawTimestamp = raw["timestamp"];
    const rawActorId =
      raw["actor_id"] !== null && raw["actor_id"] !== undefined
        ? String(raw["actor_id"]).trim()
        : null;
    const actorId = rawActorId === "" ? null : rawActorId;
    const department = String(raw["department"] ?? "").trim();
    const system = String(raw["system"] ?? "").trim();
    const stepInstance = String(raw["step_instance"] ?? "").trim();

    // Required field validation
    if (
      !eventId ||
      !caseId ||
      !activity ||
      !rawLifecycle ||
      rawTimestamp === null ||
      rawTimestamp === undefined ||
      rawTimestamp === "" ||
      !stepInstance
    ) {
      quarantinedCount++;
      sourceRecords.push({
        sheet: eventLogSheet.name,
        row: sourceRow,
        values: raw,
        disposition: "quarantined",
      });
      issues.push({
        code: "MALFORMED_RECORD",
        severity: "warning",
        sheet: eventLogSheet.name,
        row: sourceRow,
        caseId: caseId || null,
        eventIds: eventId ? [eventId] : [],
        message: `Missing required event fields on row ${sourceRow}.`,
      });
      continue;
    }

    // Lifecycle validation
    let lifecycle: "Start" | "Complete";
    const lowerLifecycle = rawLifecycle.toLowerCase();
    if (lowerLifecycle === "start") {
      lifecycle = "Start";
    } else if (lowerLifecycle === "complete") {
      lifecycle = "Complete";
    } else {
      quarantinedCount++;
      sourceRecords.push({
        sheet: eventLogSheet.name,
        row: sourceRow,
        values: raw,
        disposition: "quarantined",
      });
      issues.push({
        code: "BAD_LIFECYCLE",
        severity: "warning",
        sheet: eventLogSheet.name,
        row: sourceRow,
        caseId,
        eventIds: [eventId],
        message: `Invalid lifecycle value: "${rawLifecycle}". Expected "Start" or "Complete".`,
      });
      continue;
    }

    // Timestamp validation
    const tsResult = parseTimestampToEpochMs(rawTimestamp);
    if (!tsResult.success) {
      quarantinedCount++;
      sourceRecords.push({
        sheet: eventLogSheet.name,
        row: sourceRow,
        values: raw,
        disposition: "quarantined",
      });
      issues.push({
        code: "INVALID_TIMESTAMP",
        severity: "warning",
        sheet: eventLogSheet.name,
        row: sourceRow,
        caseId,
        eventIds: [eventId],
        message: `Invalid timestamp "${rawTimestamp}": ${tsResult.error}`,
      });
      continue;
    }
    const tsMs = tsResult.epochMs;

    // Orphan case validation
    if (!knownCaseIds.has(caseId)) {
      quarantinedCount++;
      sourceRecords.push({
        sheet: eventLogSheet.name,
        row: sourceRow,
        values: raw,
        disposition: "quarantined",
      });
      issues.push({
        code: "ORPHAN_CASE",
        severity: "warning",
        sheet: eventLogSheet.name,
        row: sourceRow,
        caseId,
        eventIds: [eventId],
        message: `Orphan event "${eventId}" references unknown case "${caseId}".`,
      });
      continue;
    }

    // Duplicate check
    const existingList = eventIdMap.get(eventId);
    if (existingList && existingList.length > 0) {
      const first = existingList[0];
      const isIdentical =
        first.event.caseId === caseId &&
        first.event.activity === activity &&
        first.event.lifecycle === lifecycle &&
        first.event.tsMs === tsMs &&
        first.event.actorId === actorId &&
        first.event.department === department &&
        first.event.system === system &&
        first.event.stepInstance === stepInstance;

      if (isIdentical) {
        // Identical duplicate: ignore subsequent occurrences
        ignoredCount++;
        sourceRecords.push({
          sheet: eventLogSheet.name,
          row: sourceRow,
          values: raw,
          disposition: "ignored",
        });
        issues.push({
          code: "DUPLICATE_IDENTICAL",
          severity: "warning",
          sheet: eventLogSheet.name,
          row: sourceRow,
          caseId,
          eventIds: [eventId],
          message: `Identical duplicate event ID "${eventId}" on row ${sourceRow}; row ignored.`,
        });
        continue;
      } else {
        // Conflicting duplicate ID!
        // Quarantine this occurrence and track caseId
        quarantinedCount++;
        sourceRecords.push({
          sheet: eventLogSheet.name,
          row: sourceRow,
          values: raw,
          disposition: "quarantined",
        });
        issues.push({
          code: "DUPLICATE_CONFLICT",
          severity: "warning",
          sheet: eventLogSheet.name,
          row: sourceRow,
          caseId,
          eventIds: [eventId],
          message: `Conflicting duplicate event ID "${eventId}" on row ${sourceRow}; quarantined.`,
        });

        // Also quarantine the previously accepted candidate(s) for this event ID if not already quarantined
        for (const prev of existingList) {
          const prevIdx = acceptedCandidates.indexOf(prev);
          if (prevIdx !== -1) {
            acceptedCandidates.splice(prevIdx, 1);
            acceptedCount--;
            quarantinedCount++;
            const prevSrc = sourceRecords.find(
              (s) => s.sheet === eventLogSheet.name && s.row === prev.sourceRow,
            );
            if (prevSrc) {
              prevSrc.disposition = "quarantined";
            }
            issues.push({
              code: "DUPLICATE_CONFLICT",
              severity: "warning",
              sheet: eventLogSheet.name,
              row: prev.sourceRow,
              caseId: prev.event.caseId,
              eventIds: [eventId],
              message: `Conflicting duplicate event ID "${eventId}" invalidated prior row ${prev.sourceRow}; quarantined.`,
            });
          }
        }
        continue;
      }
    }

    // Check unknown actor (warning only; usable evidence)
    if (actorId && !knownActors.has(actorId)) {
      issues.push({
        code: "UNKNOWN_ACTOR",
        severity: "warning",
        sheet: eventLogSheet.name,
        row: sourceRow,
        caseId,
        eventIds: [eventId],
        message: `Unknown actor ID "${actorId}" on event "${eventId}".`,
      });
    }

    // Check unknown activity (warning only; usable evidence)
    if (!knownActivities.has(activity)) {
      issues.push({
        code: "UNKNOWN_ACTIVITY",
        severity: "warning",
        sheet: eventLogSheet.name,
        row: sourceRow,
        caseId,
        eventIds: [eventId],
        message: `Unknown activity "${activity}" on event "${eventId}" not in SOP.`,
      });
    }

    // Accept candidate
    const candidate: EventCandidate = {
      event: {
        eventId,
        caseId,
        activity,
        lifecycle,
        tsMs,
        actorId,
        department,
        system,
        stepInstance,
        sourceRow,
      },
      rawValues: raw,
      sourceRow,
      rawRowIndex: idx,
    };

    acceptedCandidates.push(candidate);
    acceptedCount++;

    if (!eventIdMap.has(eventId)) {
      eventIdMap.set(eventId, []);
    }
    eventIdMap.get(eventId)!.push(candidate);

    sourceRecords.push({
      sheet: eventLogSheet.name,
      row: sourceRow,
      values: raw,
      disposition: "accepted",
    });
  }

  // Count reconciliation verification
  const reconciled =
    acceptedCount + ignoredCount + quarantinedCount === rawEventsCount;
  if (!reconciled) {
    issues.push({
      code: "RECONCILIATION_ERROR",
      severity: "fatal",
      sheet: eventLogSheet.name,
      row: null,
      caseId: null,
      eventIds: [],
      message: `Event counts do not reconcile: raw=${rawEventsCount}, sum=${acceptedCount + ignoredCount + quarantinedCount}`,
    });
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: "rejected",
        counts: {
          rawEvents: rawEventsCount,
          accepted: 0,
          ignored: 0,
          quarantined: rawEventsCount,
          cases: cases.length,
        },
        issues,
      },
    };
  }

  // Determine status
  let status: "ready" | "partial" | "rejected" = "ready";
  if (
    quarantinedCount > 0 ||
    issues.some((issue) =>
      ["INVALID_TIMESTAMP", "MISSING_PAIR", "ACTIVITY_MISMATCH"].includes(
        issue.code,
      ),
    )
  ) {
    status = "partial";
  }

  const finalEvents = acceptedCandidates.map((c) => c.event);

  const dataset: NormalizedDataset = {
    datasetId: options.datasetId,
    inputHash,
    scenario: options.scenario,
    schemaVersion: "2",
    events: finalEvents,
    cases,
    sop,
    policies,
    employees,
    sourceRecords,
    issues,
  };

  const report: ImportResult = {
    datasetId: options.datasetId,
    status,
    counts: {
      rawEvents: rawEventsCount,
      accepted: acceptedCount,
      ignored: ignoredCount,
      quarantined: quarantinedCount,
      cases: cases.length,
    },
    issues,
  };

  return { dataset, report };
}
