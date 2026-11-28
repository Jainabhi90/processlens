import type { ConformanceResult, DeepReadonly, Finding } from '@/contracts';
import type {
  ComplianceCategoryKey,
  ComplianceCategoryMetrics,
  ComplianceEvidenceCompleteness,
  ComplianceFindingRecord,
  ComplianceFindingStatus,
  CompliancePreparedData,
} from './types';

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

  return 'mandatory_gaps';
}

export function adaptFindingToRecord(
  finding: DeepReadonly<Finding> | Finding,
  conformance?: DeepReadonly<ConformanceResult> | ConformanceResult,
  caseStatus?: string,
): ComplianceFindingRecord {
  const category = categorizeFinding(finding, conformance);

  const isPending =
    caseStatus?.toLowerCase().includes('progress') ||
    conformance?.verdict === 'incomplete' ||
    category === 'incomplete_cases';
  const findingStatus: ComplianceFindingStatus = isPending ? 'pending' : 'final';

  const evidenceCompleteness: ComplianceEvidenceCompleteness =
    finding.quality === 'complete' ? 'complete' : 'partial';

  return {
    id: finding.id,
    datasetId: finding.datasetId,
    kind: finding.kind,
    title: finding.title,
    value: finding.value,
    unit: finding.unit,
    sampleSize: finding.sampleSize,
    method: finding.method,
    filter: structuredClone(finding.filter) as Record<string, unknown>,
    caseIds: [...(finding.caseIds || [])],
    eventIds: [...(finding.eventIds || [])],
    ruleIds: [...(finding.ruleIds || [])],
    limitations: [...(finding.limitations || [])],
    recommendation: finding.recommendation,
    quality: finding.quality,
    code: finding.code,
    caseId: finding.caseId,
    message: finding.message,
    evidenceIds: finding.evidenceIds ? [...finding.evidenceIds] : undefined,
    category,
    findingStatus,
    evidenceCompleteness,
    flags: conformance?.flags ? [...conformance.flags] : [],
  };
}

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
