/**
 * ProcessLens Universal XLSX Ingestion Engine.
 *
 * Implements AB-02: Universal Ingestion & Data Quality.
 * - XLSX only, streaming ZIP parsing via yauzl, strictly bounded.
 * - Rejects encrypted, malformed, or macro-enabled workbooks.
 * - Extracts sheets by header names, not positional indexes.
 * - Normalizes ISO timestamps to IST (+05:30) epoch milliseconds.
 * - Deterministic duplicate handling and quarantine of corrupt records.
 * - Full provenance preservation via SourceRecord.
 */

import type {
  IngestWorkbook,
  IngestionOutput,
  ParseOptions,
} from "../../contracts/handoff";
import { inspectAndExtractArchive } from "./archive";
import { parseWorkbookStructure } from "./parser";
import { normalizeAndValidateWorkbook } from "./normalizer";

export const ingestWorkbook: IngestWorkbook = async (
  bytes: Uint8Array,
  options: Readonly<ParseOptions>,
): Promise<IngestionOutput> => {
  // 1. Inspect archive, security boundaries, and upload limits
  const archiveResult = await inspectAndExtractArchive(bytes, options);
  if (!archiveResult.success) {
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: "rejected",
        counts: {
          rawEvents: 0,
          accepted: 0,
          ignored: 0,
          quarantined: 0,
          cases: 0,
        },
        issues: [
          {
            code: archiveResult.code,
            severity: "fatal",
            sheet: "Workbook",
            row: null,
            caseId: null,
            eventIds: [],
            message: archiveResult.error,
          },
        ],
      },
    };
  }

  // 2. Parse OpenXML workbook structure & worksheets
  const structure = parseWorkbookStructure(
    archiveResult.entries,
    options.maxEventRows,
  );

  // If fatal issues in parsing structure (missing workbook.xml, missing worksheet entry, bad header, etc.)
  if (structure.issues.some((i) => i.severity === "fatal")) {
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: "rejected",
        counts: {
          rawEvents: 0,
          accepted: 0,
          ignored: 0,
          quarantined: 0,
          cases: 0,
        },
        issues: structure.issues,
      },
    };
  }

  // 3. Normalize & validate rows, headers, and contracts
  return normalizeAndValidateWorkbook(
    structure,
    archiveResult.inputHash,
    options,
  );
};

export * from "./datetime";
export * from "./archive";
export * from "./parser";
export * from "./normalizer";
