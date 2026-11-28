import type { DatasetSnapshot } from '../../src/contracts';
type SnapshotFixture = { metadata?: Partial<DatasetSnapshot['metadata']>; dataset?: Partial<DatasetSnapshot['dataset']>; snapshot?: Partial<DatasetSnapshot['snapshot']>; conformance?: DatasetSnapshot['conformance'] };
/** Complete canonical synthetic fixtures for focused serializer tests. Never used by production. */
export function makeSnapshot(value: SnapshotFixture): DatasetSnapshot {
  const datasetId = value.metadata?.datasetId ?? 'synthetic-test';
  const inputHash = value.metadata?.inputHash ?? 'synthetic-input';
  const engineVersion = value.metadata?.engineVersion ?? '0.2.0';
  const cases = value.snapshot?.cases ?? [];
  return {
    metadata: { datasetId, name: 'Synthetic serializer fixture', inputHash, scenario: 'procurement', importedAtMs: 0, schemaVersion: '2', engineVersion, status: 'ready', counts: { cases: cases.length, events: 0, completed: cases.filter(c => c.status === 'Completed').length, inProgress: cases.filter(c => c.status === 'In progress').length, unknown: cases.filter(c => c.status === 'Unknown').length }, health: { datasetId, status: 'ready', counts: { rawEvents: 0, accepted: 0, ignored: 0, quarantined: 0, cases: cases.length }, issues: [] }, ...value.metadata },
    dataset: { datasetId, inputHash, scenario: 'procurement', schemaVersion: '2', events: [], cases: [], sop: [], policies: [], employees: [], sourceRecords: [], issues: [], ...value.dataset },
    snapshot: { datasetId, inputHash, engineVersion, findings: [], cases, ...value.snapshot },
    conformance: value.conformance ?? [],
  };
}
