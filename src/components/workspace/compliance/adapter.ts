import type { ConformanceResult, DeepReadonly, Finding } from '@/contracts';
import type {
  ComplianceCategoryKey,
  ComplianceCategoryMetrics,
  ComplianceEvidenceCompleteness,
  ComplianceFindingRecord,
  ComplianceFindingStatus,
  CompliancePreparedData,
} from './types';

/** Presentation decisions belong to the consumer, never the shared Finding. */
export type CompliancePresentation = {
  category: ComplianceCategoryKey;
  findingStatus: ComplianceFindingStatus | null;
  flags?: readonly string[];
};

/** Preserve dataset and every evidence reference, with no guessed case or verdict. */
export function toComplianceFindingRecord(
  finding: DeepReadonly<Finding>,
  presentation: CompliancePresentation,
): ComplianceFindingRecord {
  return {
    ...structuredClone(finding),
    category: presentation.category,
    findingStatus: presentation.findingStatus,
    evidenceCompleteness: finding.quality === 'unknown' ? null : finding.quality,
    ...(presentation.flags ? { flags: [...presentation.flags] } : {}),
  };
}

/**
 * Categorize a finding into one of the 5 canonical categories.
 * For unclassified hypotheses/observations without matching rules/flags, defaults to 'evidence_gaps'
 * (never fabricates a mandatory control gap).
 */
export function categorizeFinding(
  finding: DeepReadonly<Finding> | Finding,
  conformance?: DeepReadonly<ConformanceResult> | ConformanceResult,
): ComplianceCategoryKey {
  const ruleIds = (finding.ruleIds || []).map((r) => r.toUpperCase());
  const flags = (conformance?.flags || []).map((f) => f.toUpperCase());
  const title = (finding.title || '').toLowerCase();

  if (
    ruleIds.some((r) => r.includes('MANDATORY')) ||
    flags.some((f) => f.includes('MANDATORY')) ||
    title.includes('mandatory')
  ) {
    return 'mandatory_gaps';
  }

  if (
    ruleIds.some(
      (r) => r.includes('ROUTE') || r.includes('UNAUTHORIZED') || r.includes('P3'),
    ) ||
    flags.some((f) => f.includes('ALTERNATIVE') || f.includes('ROUTE')) ||
    title.includes('route') ||
    title.includes('unauthorized')
  ) {
    return 'unauthorized_routes';
  }

  if (
    ruleIds.some((r) => r.includes('REWORK') || r.includes('REPEAT')) ||
    flags.some((f) => f.includes('REWORK') || f.includes('REPEAT')) ||
    title.includes('rework') ||
    title.includes('repeat')
  ) {
    return 'review_rework';
  }

  if (
    ruleIds.some((r) => r.includes('INCOMPLETE')) ||
    flags.some((f) => f.includes('INCOMPLETE')) ||
    title.includes('incomplete') ||
    title.includes('open')
  ) {
    return 'incomplete_cases';
  }

  if (
    ruleIds.some((r) => r.includes('EVIDENCE')) ||
    flags.some((f) => f.includes('EVIDENCE')) ||
    title.includes('evidence')
  ) {
    return 'evidence_gaps';
  }

  // Default for unclassified finding/hypothesis is evidence_gaps (never fabricated mandatory_gaps)
  return 'evidence_gaps';
}

/**
 * Adapts a domain Finding to a UI record preserving unknown/zero semantics.
 */
export function adaptFindingToRecord(
  finding: DeepReadonly<Finding> | Finding,
  conformance?: DeepReadonly<ConformanceResult> | ConformanceResult,
  caseStatus?: string,
): ComplianceFindingRecord {
  const category = categorizeFinding(finding, conformance);

  // Finding status: null if unknown case/conformance; otherwise 'pending' or 'final'
  let findingStatus: ComplianceFindingStatus | null = null;
  if (conformance || caseStatus) {
    const isPending =
      caseStatus?.toLowerCase().includes('progress') ||
      conformance?.verdict === 'incomplete' ||
      category === 'incomplete_cases';
    findingStatus = isPending ? 'pending' : 'final';
  }

  // Evidence completeness: null if quality === 'unknown', otherwise preserve quality
  const evidenceCompleteness: ComplianceEvidenceCompleteness | null =
    finding.quality === 'unknown' ? null : finding.quality === 'complete' ? 'complete' : 'partial';

  return {
    ...structuredClone(finding),
    category,
    findingStatus,
    evidenceCompleteness,
    flags: conformance?.flags ? [...conformance.flags] : [],
  };
}

/**
 * Prepares full compliance view data from conformance and case results.
 */
export function adaptConformanceToComplianceData(
  datasetLabel: string,
  totalCases: number,
  conformanceList: readonly DeepReadonly<ConformanceResult>[] | readonly ConformanceResult[],
  casesList: readonly { readonly caseId: string; readonly status?: string }[] = [],
): CompliancePreparedData {
  const caseStatusMap = new Map<string, string>();
  for (const c of casesList) {
    if (c.status) caseStatusMap.set(c.caseId, c.status);
  }

  const allRecords: ComplianceFindingRecord[] = [];
  const categoryFlaggedCases: Record<ComplianceCategoryKey, Set<string>> = {
    mandatory_gaps: new Set(),
    unauthorized_routes: new Set(),
    review_rework: new Set(),
    incomplete_cases: new Set(),
    evidence_gaps: new Set(),
  };

  for (const conf of conformanceList) {
    const status = caseStatusMap.get(conf.caseId);

    // Track conformance flags on case level for category counts
    for (const flag of conf.flags || []) {
      const u = flag.toUpperCase();
      if (u.includes('MANDATORY')) categoryFlaggedCases.mandatory_gaps.add(conf.caseId);
      if (u.includes('UNAUTHORIZED') || u.includes('UNKNOWN_ROUTE'))
        categoryFlaggedCases.unauthorized_routes.add(conf.caseId);
      if (u.includes('REWORK') || u.includes('REPEATED'))
        categoryFlaggedCases.review_rework.add(conf.caseId);
      if (u.includes('INCOMPLETE') || conf.verdict === 'incomplete')
        categoryFlaggedCases.incomplete_cases.add(conf.caseId);
      if (u.includes('EVIDENCE_GAP')) categoryFlaggedCases.evidence_gaps.add(conf.caseId);
    }

    for (const finding of conf.findings || []) {
      const record = adaptFindingToRecord(finding, conf, status);
      allRecords.push(record);
      for (const cid of record.caseIds || []) {
        categoryFlaggedCases[record.category].add(cid);
      }
      if (conf.caseId) {
        categoryFlaggedCases[record.category].add(conf.caseId);
      }
    }
  }

  const categories: Record<ComplianceCategoryKey, ComplianceCategoryMetrics> = {
    mandatory_gaps: {
      count: categoryFlaggedCases.mandatory_gaps.size,
      denominator: totalCases,
    },
    unauthorized_routes: {
      count: categoryFlaggedCases.unauthorized_routes.size,
      denominator: totalCases,
    },
    review_rework: {
      count: categoryFlaggedCases.review_rework.size,
      denominator: totalCases,
    },
    incomplete_cases: {
      count: categoryFlaggedCases.incomplete_cases.size,
      denominator: totalCases,
    },
    evidence_gaps: {
      count: categoryFlaggedCases.evidence_gaps.size,
      denominator: totalCases,
    },
  };

  return {
    datasetLabel,
    totalFindings: allRecords.length,
    totalCasesDenominator: totalCases,
    categories,
    findings: allRecords,
  };
}
