import type { ConformanceResult, EvaluateConformance, IngestWorkbook, NormalizedDataset, ReconstructCases, Scenario, Snapshot, ValidateDataset, ImportResult, DeepReadonly } from '../../contracts';
import { ENGINE_VERSION } from '../../contracts';
import { ingestWorkbook } from '../../core/ingestion';
import { validateDataset } from '../../core/validation';
import { reconstructCases } from '../../core/reconstruction';
import { evaluateConformance } from '../../core/compliance';

export type ProductionPipeline = { ingestWorkbook?: IngestWorkbook; validateDataset?: ValidateDataset; reconstructCases?: ReconstructCases; evaluateConformance?: EvaluateConformance };
const production: Required<ProductionPipeline> = { ingestWorkbook, validateDataset, reconstructCases, evaluateConformance };
let currentPipeline: ProductionPipeline = production;
/** Explicit test composition. Production is wired statically and requires no registration. */
export function setProductionPipeline(pipeline?: ProductionPipeline) { currentPipeline = pipeline ?? production; }
export function getProductionPipeline() { return currentPipeline; }

export function analyzeDataset(dataset: DeepReadonly<NormalizedDataset>): { snapshot: Snapshot; conformance: ConformanceResult[] } {
  if (!currentPipeline.reconstructCases || !currentPipeline.evaluateConformance) throw new Error('Missing analysis handlers.');
  const cases = currentPipeline.reconstructCases(dataset);
  const conformance = currentPipeline.evaluateConformance({ dataset, cases });
  const byId = new Map(conformance.map(c => [c.caseId, c]));
  if (byId.size !== cases.length || conformance.length !== cases.length) throw new Error('Incomplete conformance result.');
  const analyzed = cases.map(c => {
    const result = byId.get(c.caseId);
    if (!result) throw new Error('Missing conformance result.');
    return { ...c, route: result.route, flags: [...new Set([...c.flags, ...result.flags])], evidenceIds: [...new Set([...c.evidenceIds, ...result.evidenceIds])], dataQuality: c.dataQuality === 'invalid' || result.quality === 'invalid' ? 'invalid' as const : c.dataQuality === 'partial' || result.quality === 'partial' ? 'partial' as const : 'complete' as const };
  });
  return { snapshot: { datasetId: dataset.datasetId, inputHash: dataset.inputHash, engineVersion: ENGINE_VERSION, cases: analyzed, findings: conformance.flatMap(c => c.findings) }, conformance };
}

export async function executeProductionPipeline(bytes: Uint8Array, options: { datasetId: string; name: string; scenario: Scenario; maxUploadBytes: number; maxEventRows: number; maxExpandedBytes: number; maxArchiveEntries: number }): Promise<{ dataset: NormalizedDataset | null; report: ImportResult; snapshot: Snapshot | null; conformance: ConformanceResult[] }> {
  if (!currentPipeline.ingestWorkbook || !currentPipeline.validateDataset || !currentPipeline.reconstructCases || !currentPipeline.evaluateConformance) {
    return { dataset: null, snapshot: null, conformance: [], report: { datasetId: null, status: 'rejected', counts: { rawEvents: 0, accepted: 0, ignored: 0, quarantined: 0, cases: 0 }, issues: [{ code: 'MISSING_PIPELINE_HANDLERS', severity: 'fatal', sheet: 'System', row: null, caseId: null, eventIds: [], message: 'Production handlers are unavailable.' }] } };
  }
  const output = await currentPipeline.ingestWorkbook(bytes, options);
  if (!output.dataset || output.report.status === 'rejected') return { dataset: null, report: output.report, snapshot: null, conformance: [] };
  const dataset = structuredClone(output.dataset);
  const additional = currentPipeline.validateDataset(dataset);
  const seen = new Set(dataset.issues.map(i => JSON.stringify(i)));
  for (const issue of additional) if (!seen.has(JSON.stringify(issue))) { dataset.issues.push(issue); seen.add(JSON.stringify(issue)); }
  const fatal = dataset.issues.some(i => i.severity === 'fatal');
  const report: ImportResult = { ...output.report, issues: structuredClone(dataset.issues), status: fatal ? 'rejected' : output.report.status, datasetId: fatal ? null : dataset.datasetId };
  if (fatal) { report.counts = { ...report.counts, accepted: 0, ignored: 0, quarantined: report.counts.rawEvents }; return { dataset: null, report, snapshot: null, conformance: [] }; }
  return { dataset, report, ...analyzeDataset(dataset) };
}
