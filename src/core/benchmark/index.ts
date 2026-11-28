import type { CaseInput, CaseResult, NormalizedDataset, Snapshot } from '../../contracts';

export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

export type CohortFilter = {
  status?: string;
  priority?: string;
  complexity?: string;
  site?: string;
  channel?: string;
  variant?: string;
  q?: string;
};

export type BenchmarkRow = {
  dataset_id: string;
  case_id: string;
  case_status: string;
  ordered_path: string[];
  completed_path: string[];
  elapsed_min: number | null;
  elapsed_kind: CaseResult['elapsedKind'];
  longest_wait_activity: string | null;
  longest_wait_min: number | null;
  longest_wait_step: string | null;
  route: string;
  deviation_flags: string[];
  evidence_ids: string[];
  data_quality: CaseResult['dataQuality'];
};

export type BenchmarkExport = {
  rows: BenchmarkRow[];
  metadata: {
    datasetId: string;
    schemaVersion: string;
    engineVersion: string;
    inputHash: string;
    timingPolicy: string;
    filter: CohortFilter;
  };
};

export type DatasetSnapshotInput = {
  metadata?: {
    datasetId?: string;
    name?: string;
    inputHash?: string;
    schemaVersion?: string;
    engineVersion?: string;
    timingPolicy?: string;
    [key: string]: unknown;
  };
  dataset?: Partial<NormalizedDataset> & {
    datasetId?: string;
    cases?: CaseInput[];
    events?: unknown[];
  };
  snapshot: Snapshot | {
    datasetId?: string;
    inputHash?: string;
    engineVersion?: string;
    cases: CaseResult[];
  };
  conformance?: unknown[];
};

export type BuildBenchmarkExport = (
  input: DeepReadonly<DatasetSnapshotInput>,
  filter?: Readonly<CohortFilter>
) => BenchmarkExport;

export type SerializeBenchmarkCsv = (
  output: DeepReadonly<BenchmarkExport>
) => string;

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

/**
 * Filter predicate for a single case against CohortFilter.
 * All criteria are ANDed together.
 */
export function matchesCohortFilter(
  caseResult: DeepReadonly<CaseResult>,
  caseInput: DeepReadonly<CaseInput> | undefined,
  filter: Readonly<CohortFilter>
): boolean {
  if (filter.status !== undefined && filter.status !== '') {
    const matchesStatus =
      caseResult.status === filter.status ||
      (caseInput?.status !== undefined && caseInput.status === filter.status);
    if (!matchesStatus) return false;
  }

  if (filter.priority !== undefined && filter.priority !== '') {
    if (!caseInput || caseInput.priority !== filter.priority) return false;
  }

  if (filter.complexity !== undefined && filter.complexity !== '') {
    if (!caseInput || caseInput.complexity !== filter.complexity) return false;
  }

  if (filter.site !== undefined && filter.site !== '') {
    if (!caseInput || caseInput.site !== filter.site) return false;
  }

  if (filter.channel !== undefined && filter.channel !== '') {
    if (!caseInput || caseInput.channel !== filter.channel) return false;
  }

  if (filter.variant !== undefined && filter.variant !== '') {
    const pathJson = JSON.stringify(caseResult.path ?? []);
    if (pathJson !== filter.variant) return false;
  }

  if (filter.q !== undefined && filter.q !== '') {
    const query = filter.q.toLowerCase();
    if (!caseResult.caseId.toLowerCase().includes(query)) return false;
  }

  return true;
}

/**
 * Deterministically transform canonical dataset snapshot into benchmark export rows.
 * Cases are sorted deterministically by case ID in lexicographical code-unit order.
 */
export const buildBenchmarkExport: BuildBenchmarkExport = (
  input,
  filter: Readonly<CohortFilter> = {}
): BenchmarkExport => {
  const datasetId =
    input.metadata?.datasetId ??
    input.snapshot?.datasetId ??
    input.dataset?.datasetId ??
    'unknown-dataset';

  const schemaVersion =
    String(input.metadata?.schemaVersion ?? '1');

  const engineVersion =
    String(input.metadata?.engineVersion ?? input.snapshot?.engineVersion ?? '0.2.0');

  const inputHash =
    String(input.metadata?.inputHash ?? input.snapshot?.inputHash ?? '');

  const timingPolicy =
    String(
      input.metadata?.timingPolicy ??
      'P1:pair_step_instance;P2:wait_opened_at_and_prior_completion'
    );

  const rawCases = (input.snapshot?.cases ?? []) as readonly DeepReadonly<CaseResult>[];
  const rawCaseInputs = (input.dataset?.cases ?? []) as readonly DeepReadonly<CaseInput>[];

  const caseInputMap = new Map<string, DeepReadonly<CaseInput>>();
  for (const ci of rawCaseInputs) {
    if (ci && ci.caseId) {
      caseInputMap.set(ci.caseId, ci);
    }
  }

  // Filter cases according to validated filter
  const filteredCases: DeepReadonly<CaseResult>[] = [];
  for (const cr of rawCases) {
    if (!cr || !cr.caseId) continue;
    const ci = caseInputMap.get(cr.caseId);
    if (matchesCohortFilter(cr, ci, filter)) {
      filteredCases.push(cr);
    }
  }

  // Sort deterministically by case_id using standard code-unit comparison
  filteredCases.sort((a, b) => {
    if (a.caseId < b.caseId) return -1;
    if (a.caseId > b.caseId) return 1;
    return 0;
  });

  // Map to benchmark rows preserving full numeric precision and nulls
  const rows: BenchmarkRow[] = filteredCases.map((cr) => {
    const elapsedMin =
      cr.elapsedMin === null || cr.elapsedMin === undefined
        ? null
        : Number(cr.elapsedMin);

    const longestWaitMin =
      cr.longestWait && cr.longestWait.minutes !== null && cr.longestWait.minutes !== undefined
        ? Number(cr.longestWait.minutes)
        : null;

    const longestWaitActivity =
      cr.longestWait?.activity ?? null;

    const longestWaitStep =
      cr.longestWait?.stepKey ?? null;

    return {
      dataset_id: String(datasetId),
      case_id: String(cr.caseId),
      case_status: String(cr.status ?? 'Unknown'),
      ordered_path: Array.isArray(cr.path) ? [...cr.path] : [],
      completed_path: Array.isArray(cr.completedPath) ? [...cr.completedPath] : [],
      elapsed_min: elapsedMin,
      elapsed_kind: cr.elapsedKind ?? 'unknown',
      longest_wait_activity: longestWaitActivity,
      longest_wait_min: longestWaitMin,
      longest_wait_step: longestWaitStep,
      route: String(cr.route ?? 'UNKNOWN'),
      deviation_flags: Array.isArray(cr.flags) ? [...cr.flags] : [],
      evidence_ids: Array.isArray(cr.evidenceIds) ? [...cr.evidenceIds] : [],
      data_quality: cr.dataQuality ?? 'invalid',
    };
  });

  return {
    rows,
    metadata: {
      datasetId: String(datasetId),
      schemaVersion,
      engineVersion,
      inputHash,
      timingPolicy,
      filter: { ...filter },
    },
  };
};

/**
 * Safe CSV field escaping with formula injection protection (CSV Injection / CWE-1236).
 * Protects against formula injection involving =, +, -, @, \t, \r while preserving
 * legitimate numeric values.
 */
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

  if (hasFormulaTrigger) {
    const trimmed = text.trim();
    // Check if the trimmed value represents a pure legitimate number: e.g. "-123", "+45.67", "0.5"
    // Leading +, - followed by valid digits is a legitimate number, NOT a formula injection attempt.
    const isPureNumber = /^[+\-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+\-]?\d+)?$/.test(trimmed);
    const startsWithSign = trimmed.startsWith('+') || trimmed.startsWith('-');

    if (isPureNumber && startsWithSign) {
      // Legitimate numeric value. If it has no malicious control prefix, preserve as-is.
      if (!/^[\t\r\n]/.test(text)) {
        // Safe legitimate number
      } else {
        // Starts with control characters - prefix with single quote to prevent bypass
        text = `'${text}`;
      }
    } else {
      // Starts with '=', '@', or is a formula expression like '+cmd' or '-2+3'
      text = `'${text}`;
    }
  }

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
