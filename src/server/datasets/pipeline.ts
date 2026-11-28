import type { CaseResult, Finding, ImportResult, NormalizedDataset, Snapshot } from '../../contracts';

export interface PipelineHandlers {
  ingest?: (
    bytes: Uint8Array,
    options: { datasetId: string; scenario: string; maxUploadBytes: number }
  ) => Promise<{ dataset: NormalizedDataset | null; report: ImportResult }>;
  reconstruct?: (dataset: NormalizedDataset) => CaseResult[];
  conformance?: (dataset: NormalizedDataset, cases: CaseResult[]) => { cases: CaseResult[]; findings: Finding[] };
}

let registeredHandlers: PipelineHandlers = {};

export function setPipelineHandlers(handlers: PipelineHandlers): void {
  registeredHandlers = { ...handlers };
}

export function getPipelineHandlers(): PipelineHandlers {
  return registeredHandlers;
}

export function isZipOrXlsx(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // ZIP local file header signature: PK\x03\x04
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export async function executePipeline(
  bytes: Uint8Array,
  options: { datasetId: string; scenario: string; maxUploadBytes: number; engineVersion: string }
): Promise<{ dataset: NormalizedDataset | null; report: ImportResult; snapshot: Snapshot | null }> {
  if (registeredHandlers.ingest) {
    const ingestOutput = await registeredHandlers.ingest(bytes, {
      datasetId: options.datasetId,
      scenario: options.scenario,
      maxUploadBytes: options.maxUploadBytes,
    });

    if (!ingestOutput.dataset || ingestOutput.report.status === 'invalid') {
      return { dataset: null, report: ingestOutput.report, snapshot: null };
    }

    const reconstructedCases = registeredHandlers.reconstruct
      ? registeredHandlers.reconstruct(ingestOutput.dataset)
      : [];

    const conformanceOutput = registeredHandlers.conformance
      ? registeredHandlers.conformance(ingestOutput.dataset, reconstructedCases)
      : { cases: reconstructedCases, findings: [] };

    const snapshot: Snapshot = {
      datasetId: ingestOutput.dataset.datasetId,
      inputHash: ingestOutput.dataset.inputHash,
      engineVersion: options.engineVersion,
      cases: conformanceOutput.cases,
      findings: conformanceOutput.findings,
    };

    return { dataset: ingestOutput.dataset, report: ingestOutput.report, snapshot };
  }

  // Fallback validator when external upstream pipeline is not yet linked
  if (!isZipOrXlsx(bytes)) {
    return {
      dataset: null,
      report: {
        datasetId: null,
        status: 'invalid',
        issues: [
          {
            sheet: 'workbook',
            row: null,
            code: 'INVALID_WORKBOOK',
            message: 'The uploaded file is not a valid zip or Excel spreadsheet archive.',
            severity: 'error',
          },
        ],
      },
      snapshot: null,
    };
  }

  // Structural rejection for pending upstream real-pipeline integration
  return {
    dataset: null,
    report: {
      datasetId: null,
      status: 'invalid',
      issues: [
        {
          sheet: 'pipeline',
          row: null,
          code: 'PENDING_UPSTREAM_INTEGRATION',
          message: 'Upstream workbook ingestion pipeline (AG-01/AG-02/AG-03) is pending real-pipeline integration.',
          severity: 'error',
        },
      ],
    },
    snapshot: null,
  };
}
