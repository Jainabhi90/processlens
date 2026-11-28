import type { BenchmarkExport, BenchmarkRow, SerializeBenchmarkCsv, DeepReadonly, DatasetSnapshot, CohortFilter } from '../../contracts';
import { matchesCaseFilter, selectCaseCohort } from '../../contracts/filters';
export type { BenchmarkExport, BenchmarkRow, DeepReadonly, CohortFilter, DatasetSnapshot as DatasetSnapshotInput } from '../../contracts';
export const matchesCohortFilter = matchesCaseFilter;
const BENCHMARK_CSV_HEADERS: readonly string[] = [
  'dataset_id',
  'case_id',
  'case_status',
  'ordered_path',
  'completed_path',
  'elapsed_min',
  'elapsed_kind',
  'longest_wait_activity',
  'longest_wait_min',
  'longest_wait_step',
  'route',
  'deviation_flags',
  'evidence_ids',
  'data_quality',
] as const;

export function buildBenchmarkExport(input: DeepReadonly<DatasetSnapshot>, filter: Readonly<CohortFilter> = {}): BenchmarkExport {
  const { datasetId, schemaVersion, engineVersion, inputHash } = input.metadata;
  if (datasetId !== input.dataset.datasetId || datasetId !== input.snapshot.datasetId || inputHash !== input.dataset.inputHash || inputHash !== input.snapshot.inputHash || engineVersion !== input.snapshot.engineVersion) throw new Error('Inconsistent snapshot identity.');
  const rows: BenchmarkRow[] = selectCaseCohort(input.snapshot.cases, input.dataset.cases, filter).map(c => ({
    dataset_id: datasetId, case_id: c.caseId, case_status: c.status,
    ordered_path: [...c.path], completed_path: [...c.completedPath], elapsed_min: c.elapsedMin, elapsed_kind: c.elapsedKind,
    longest_wait_activity: c.longestWait?.activity ?? null, longest_wait_min: c.longestWait?.minutes ?? null, longest_wait_step: c.longestWait?.stepKey ?? null,
    route: c.route, deviation_flags: [...c.flags], evidence_ids: [...c.evidenceIds], data_quality: c.dataQuality,
  }));
  return { rows, metadata: { datasetId, schemaVersion, engineVersion, inputHash, timingPolicy: 'P1:pair_step_instance;P2:wait_opened_at_and_prior_completion', filter: { ...filter } } };
};

export function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(value);
  }

  let text: string;
  if (Array.isArray(value)) {
    // Array fields serialized to JSON
    text = JSON.stringify(value);
  } else if (typeof value === 'string') {
    text = value;
  } else {
    text = String(value);
  }

  // Check for formula injection triggers: =, +, -, @, \t, \r preceded by arbitrary whitespace/control chars
  // E.g., "=cmd", "   +calc", "\t@SUM(A1)", "-2+3"
  const hasFormulaTrigger = /^[\s\x00-\x1F]*[=+\-@\t\r]/.test(text);

  if (hasFormulaTrigger) text = `'${text}`;

  // RFC 4180 standard escaping: if text contains quote, comma, newline, or tab, wrap in quotes and escape quotes
  if (/[",\r\n\t]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

/**
 * Safe CSV serialization of BenchmarkExport rows.
 * Uses exact headers, RFC 4180 quoting, formula injection neutralization,
 * full numeric precision, and blank values for null/unknown fields.
 */
export const serializeBenchmarkCsv: SerializeBenchmarkCsv = (
  output: DeepReadonly<BenchmarkExport>
): string => {
  const headerLine = BENCHMARK_CSV_HEADERS.join(',');
  const rowLines: string[] = [headerLine];

  for (const row of output.rows) {
    const fields = [
      escapeCsvField(row.dataset_id),
      escapeCsvField(row.case_id),
      escapeCsvField(row.case_status),
      escapeCsvField(row.ordered_path),
      escapeCsvField(row.completed_path),
      escapeCsvField(row.elapsed_min),
      escapeCsvField(row.elapsed_kind),
      escapeCsvField(row.longest_wait_activity),
      escapeCsvField(row.longest_wait_min),
      escapeCsvField(row.longest_wait_step),
      escapeCsvField(row.route),
      escapeCsvField(row.deviation_flags),
      escapeCsvField(row.evidence_ids),
      escapeCsvField(row.data_quality),
    ];
    rowLines.push(fields.join(','));
  }

  return rowLines.join('\r\n') + '\r\n';
};
