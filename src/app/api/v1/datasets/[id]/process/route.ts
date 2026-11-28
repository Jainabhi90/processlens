import type { NextRequest } from 'next/server';
import type { CaseResult, SOPStep } from '@/contracts';
import { calculateDurationStats } from '@/intelligence/analytics';
import { analyzeProcess } from '@/intelligence/discovery';
import { defaultDatasetService } from '@/server/datasets';
import { failure, ok } from '@/server/http';

export function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return context.params.then(async ({ id }) => {
    if (!id?.trim()) return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    try {
      const data = await defaultDatasetService.getDatasetSnapshot(id);
      if (!data) return failure(404, 'NOT_FOUND', `Dataset '${id}' not found.`);
      const { dataset, snapshot, metadata } = data;
      const cases = structuredClone(snapshot.cases) as CaseResult[];
      const sop = structuredClone(dataset.sop) as SOPStep[];
      const discovery = analyzeProcess(cases, sop);
      const byId = new Map(cases.map(c => [c.caseId, c]));
      discovery.variants = discovery.variants.map(variant => ({ ...variant,
        medianElapsedMin: calculateDurationStats(variant.caseIds.map(id => byId.get(id)).filter(c => c?.status === 'Completed' && c.elapsedKind === 'final').map(c => c?.elapsedMin)).median,
      }));
      discovery.mandatoryGaps = data.conformance.filter(c => c.flags.includes('MISSING_MANDATORY')).length;
      return ok(discovery, {
        datasetId: metadata.datasetId,
        schemaVersion: metadata.schemaVersion,
        engineVersion: metadata.engineVersion,
      });
    } catch {
      return failure(500, 'INTERNAL_ERROR', 'Failed to retrieve process discovery data.');
    }
  });
}
