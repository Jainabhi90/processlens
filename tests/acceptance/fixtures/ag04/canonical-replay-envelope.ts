import type {
  ReplayTimeline,
  ReplaySnapshot,
} from '../../../../src/contracts/handoff';

/**
 * Canonical #23 / Chapter 26 Replay timeline response envelope.
 * Notice the top-level object envelope with `entries` array (not `timeline` or array directly).
 */
export const canonicalReplayTimeline: ReplayTimeline = {
  datasetId: 'ds-p2p-test',
  minMs: Date.UTC(2026, 0, 1, 4, 30),
  maxMs: Date.UTC(2026, 0, 1, 8, 30),
  entries: [
    {
      tsMs: Date.UTC(2026, 0, 1, 4, 30),
      kind: 'opened',
      caseId: 'P2P-CASE-001',
      eventId: null,
      stepInstance: null,
    },
    {
      tsMs: Date.UTC(2026, 0, 1, 5, 0),
      kind: 'Start',
      caseId: 'P2P-CASE-001',
      eventId: 'EVT-001',
      stepInstance: 'Vendor Selection-1',
    },
    {
      tsMs: Date.UTC(2026, 0, 1, 6, 0),
      kind: 'Complete',
      caseId: 'P2P-CASE-001',
      eventId: 'EVT-002',
      stepInstance: 'Vendor Selection-1',
    },
    {
      tsMs: Date.UTC(2026, 0, 1, 6, 30),
      kind: 'opened',
      caseId: 'P2P-CASE-002',
      eventId: null,
      stepInstance: null,
    },
  ],
};

/**
 * Canonical #23 / Chapter 26 Replay snapshot at cursor timestamp.
 */
export const canonicalReplaySnapshot: ReplaySnapshot = {
  datasetId: 'ds-p2p-test',
  asOfMs: Date.UTC(2026, 0, 1, 6, 0),
  counts: {
    waiting: 1,
    processing: 1,
    completed: 0,
    unknown: 0,
  },
  cases: [
    {
      caseId: 'P2P-CASE-001',
      state: 'processing',
      activities: ['Vendor Selection'],
      elapsedMin: 90,
      eventIds: ['EVT-001', 'EVT-002'],
      limitations: ['In-flight activity as of cursor timestamp.'],
    },
    {
      caseId: 'P2P-CASE-002',
      state: 'waiting',
      activities: [],
      elapsedMin: 0,
      eventIds: [],
      limitations: ['Opened, awaiting initial activity.'],
    },
  ],
  risks: [
    {
      caseId: 'P2P-CASE-001',
      asOfMs: Date.UTC(2026, 0, 1, 6, 0),
      state: 'processing',
      activity: 'Vendor Selection',
      level: 'high',
      elapsedMin: 90,
      p75: 60,
      p90: 80,
      sampleSize: 45,
      cohort: 'Vendor Selection / High / Standard',
      historicalCaseIds: ['P2P-HIST-01'],
      eventIds: ['EVT-001'],
      limitations: ['Empirical historical benchmark correlation.'],
    },
  ],
};
