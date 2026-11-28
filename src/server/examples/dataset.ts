import type { DatasetSnapshot } from '@/contracts';
import { ENGINE_VERSION } from '@/contracts';
import { serverConfig } from '@/server/config';
import { executeProductionPipeline } from '@/server/datasets/pipeline';
import { buildExampleWorkbook, EXAMPLE_DATASET_ID, EXAMPLE_NAME } from './workbook';

let pending: Promise<DatasetSnapshot> | undefined;

/** Separate, explicitly labeled sample. Never used as a fallback for user data. */
export async function getExampleDataset(): Promise<DatasetSnapshot> {
  pending ??= (async (): Promise<DatasetSnapshot> => {
    const bytes = await buildExampleWorkbook();
    const result = await executeProductionPipeline(bytes, { ...serverConfig(), datasetId: EXAMPLE_DATASET_ID, name: EXAMPLE_NAME, scenario: 'procurement' });
    if (!result.dataset || !result.snapshot || result.report.status === 'rejected') throw new Error('Example workbook validation failed.');
    const dataset = result.dataset;
    return {
      metadata: {
        datasetId: EXAMPLE_DATASET_ID, name: EXAMPLE_NAME, inputHash: dataset.inputHash,
        scenario: 'procurement', importedAtMs: Date.parse('2026-11-01T00:00:00Z'),
        schemaVersion: dataset.schemaVersion, engineVersion: ENGINE_VERSION,
        status: result.report.status,
        counts: { cases: dataset.cases.length, events: dataset.events.length,
          completed: dataset.cases.filter(c => c.status === 'Completed').length,
          inProgress: dataset.cases.filter(c => c.status === 'In progress').length,
          unknown: dataset.cases.filter(c => c.status === 'Unknown').length },
        health: result.report,
      },
      dataset, snapshot: result.snapshot, conformance: result.conformance,
    };
  })().catch(error => { pending = undefined; throw error; });
  return structuredClone(await pending);
}
