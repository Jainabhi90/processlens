import type { DeepReadonly, Finding } from '@/contracts';
import type {
  ComplianceCategoryKey,
  ComplianceFindingRecord,
  ComplianceFindingStatus,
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
