import type { Finding } from '../../../../src/contracts';

/**
 * Fixtures for testing dataset switching race conditions (W1.2 / Q3.1 / C24 rollup).
 */
export interface DelayedDatasetResponseFixture {
  datasetId: string;
  name: string;
  scenario: string;
  totalCases: number;
  delayMs: number;
}

export const delayedDatasetA: DelayedDatasetResponseFixture = {
  datasetId: 'ds-slow-dataset-a',
  name: 'Slow Dataset Alpha',
  scenario: 'procurement',
  totalCases: 125,
  delayMs: 300,
};

export const fastDatasetB: DelayedDatasetResponseFixture = {
  datasetId: 'ds-fast-dataset-b',
  name: 'Fast Dataset Beta',
  scenario: 'it-incident',
  totalCases: 80,
  delayMs: 20,
};

/**
 * Unclassified hypothesis finding fixture for C04, C05, C06.
 */
export const unclassifiedHypothesisFinding: Finding = {
  id: 'hyp-unclassified-1',
  datasetId: 'ds-audit',
  kind: 'hypothesis',
  title: 'Preliminary unconfirmed hypothesis without case or conformance verification',
  value: 45.2,
  unit: 'min',
  sampleSize: 8,
  method: 'Observational queue aggregation',
  filter: {},
  caseIds: ['CASE-UNVERIFIED-1'],
  eventIds: ['EVT-UNVERIFIED-1'],
  ruleIds: [],
  limitations: ['Preliminary sample size', 'Observational correlation only'],
  recommendation: 'Conduct human review of case queue',
  quality: 'unknown',
};
