import type { RiskResponse } from '../../../../src/contracts/handoff';

/**
 * Canonical #23 / Chapter 26 Risk response envelope.
 * Notice the top-level object envelope with `risks` array, `asOfMs`, and canonical `Risk` fields.
 */
export const canonicalRiskResponse: RiskResponse = {
  asOfMs: Date.UTC(2026, 0, 1, 12, 0),
  trainingCutoffMs: Date.UTC(2026, 0, 1, 10, 0),
  risks: [
    {
      caseId: 'P2P-CASE-001',
      asOfMs: Date.UTC(2026, 0, 1, 12, 0),
      state: 'processing',
      activity: 'Vendor Selection',
      level: 'high',
      elapsedMin: 120,
      p75: 60,
      p90: 90,
      sampleSize: 45,
      cohort: 'Vendor Selection / High / Standard',
      historicalCaseIds: ['P2P-HIST-01', 'P2P-HIST-02'],
      eventIds: ['EVT-001', 'EVT-002'],
      limitations: [
        'Historical correlation only; does not claim causality, fault, or individual actor responsibility.',
        'Conditioned strictly on information available up to asOfMs cutoff timestamp.',
      ],
    },
    {
      caseId: 'P2P-CASE-002',
      asOfMs: Date.UTC(2026, 0, 1, 12, 0),
      state: 'waiting',
      activity: 'Budget Approval',
      level: 'watch',
      elapsedMin: 45,
      p75: 40,
      p90: 55,
      sampleSize: 60,
      cohort: 'Budget Approval / Normal / Standard',
      historicalCaseIds: ['P2P-HIST-03', 'P2P-HIST-04'],
      eventIds: ['EVT-003'],
      limitations: [
        'Historical correlation only; does not claim causality, fault, or individual actor responsibility.',
      ],
    },
  ],
  findings: [
    {
      id: 'FINDING-RISK-01',
      datasetId: 'ds-p2p-test',
      kind: 'observation',
      title: 'Vendor Selection queue delay exceeds p90 historical benchmark',
      value: 120,
      unit: 'min',
      sampleSize: 45,
      method: 'Historical cohort nearest-rank distribution',
      filter: { activity: 'Vendor Selection' },
      caseIds: ['P2P-CASE-001'],
      eventIds: ['EVT-001'],
      ruleIds: ['P1'],
      limitations: ['Observational statistical correlation only.'],
      recommendation: 'Evaluate Procurement team queue capacity.',
      quality: 'complete',
    },
  ],
  limitations: [
    'Predictions reflect historical empirical duration distributions only.',
    'Training cases finished strictly before cutoff timestamp.',
  ],
};
