import { describe, expect, it } from 'vitest';
import {
  findingSchema,
  riskQuerySchema,
  replayQuerySchema,
  riskResponseSchema,
  replaySnapshotSchema,
  replayTimelineSchema,
  type Finding,
  type RiskResponse,
  type ReplaySnapshot,
  type ReplayTimeline,
} from '../../../src/contracts';
import { parseQuery } from '../../../src/server/http';

const validFinding: Finding = {
  id: 'finding-001',
  datasetId: 'dataset-procurement-1',
  kind: 'observation',
  title: 'Observed Invoice Approval Latency',
  value: 0,
  unit: 'minutes',
  sampleSize: 1,
  method: 'Observed events',
  filter: { site: 'Bangalore' },
  caseIds: ['CASE-101'],
  eventIds: ['EV-201'],
  ruleIds: [],
  limitations: [],
  recommendation: 'Inspect approval bottlenecks',
  quality: 'complete',
};

const validRiskResponse: RiskResponse = {
  asOfMs: 1789240140000,
  trainingCutoffMs: 1789240139999,
  risks: [
    {
      caseId: 'CASE-101',
      asOfMs: 1789240140000,
      state: 'waiting',
      activity: 'Manager Approval',
      level: 'unknown',
      elapsedMin: 0,
      p75: null,
      p90: null,
      sampleSize: 0,
      cohort: 'No eligible history',
      historicalCaseIds: [],
      eventIds: ['EV-201'],
      limitations: ['Insufficient historical cohort'],
    },
  ],
  findings: [validFinding],
  limitations: [],
};

const validSnapshot: ReplaySnapshot = {
  datasetId: 'dataset-procurement-1',
  asOfMs: 0,
  counts: { waiting: 0, processing: 0, completed: 0, unknown: 1 },
  cases: [
    {
      caseId: 'CASE-101',
      state: 'unknown',
      activities: [],
      elapsedMin: null,
      eventIds: [],
      limitations: ['No events'],
    },
  ],
  risks: [],
};

const validTimeline: ReplayTimeline = {
  datasetId: 'dataset-procurement-1',
  minMs: 0,
  maxMs: 100000,
  entries: [
    {
      tsMs: 0,
      kind: 'opened',
      caseId: 'CASE-101',
      eventId: null,
      stepInstance: null,
    },
  ],
};

describe('C11 Acceptance: Canonical runtime schema evidence', () => {
  it('validates complete Finding evidence and preserves null vs measured zero', () => {
    const parsed = findingSchema.parse(validFinding);
    expect(parsed).toEqual(validFinding);

    const zeroWaitFinding = { ...validFinding, value: 0 };
    expect(findingSchema.parse(zeroWaitFinding).value).toBe(0);

    const unknownFinding = { ...validFinding, value: null, quality: 'unknown' as const, sampleSize: 0 };
    expect(findingSchema.parse(unknownFinding).value).toBeNull();
  });

  it('rejects malformed Finding schemas without leaking unvalidated custom types', () => {
    const invalidInputs = [
      null,
      {},
      { ...validFinding, eventIds: [123] },
      { ...validFinding, sampleSize: -1 },
      { ...validFinding, sampleSize: 1.5 },
      { ...validFinding, value: Infinity },
      { ...validFinding, quality: 'invalid_quality' },
      { ...validFinding, extraUnsupportedField: 'legacy' },
    ];

    for (const invalid of invalidInputs) {
      expect(findingSchema.safeParse(invalid).success).toBe(false);
      expect(riskResponseSchema.safeParse({ ...validRiskResponse, findings: [invalid] }).success).toBe(false);
    }
  });

  it('round-trips canonical risk, replay snapshot, and replay timeline schemas', () => {
    expect(riskResponseSchema.parse(validRiskResponse)).toEqual(validRiskResponse);
    expect(replaySnapshotSchema.parse(validSnapshot)).toEqual(validSnapshot);
    expect(replayTimelineSchema.parse(validTimeline)).toEqual(validTimeline);

    const emptyTimeline: ReplayTimeline = {
      datasetId: 'dataset-procurement-1',
      minMs: null,
      maxMs: null,
      entries: [],
    };
    expect(replayTimelineSchema.parse(emptyTimeline).minMs).toBeNull();
  });

  it('rejects fractional and unsafe integer timestamps (> MAX_SAFE_INTEGER)', () => {
    const invalidTimestamps = [0.5, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, -Infinity, NaN];

    for (const ts of invalidTimestamps) {
      expect(riskResponseSchema.safeParse({ ...validRiskResponse, asOfMs: ts }).success).toBe(false);
      expect(riskResponseSchema.safeParse({ ...validRiskResponse, trainingCutoffMs: ts }).success).toBe(false);
      expect(
        riskResponseSchema.safeParse({
          ...validRiskResponse,
          risks: [{ ...validRiskResponse.risks[0], asOfMs: ts }],
        }).success
      ).toBe(false);
      expect(replaySnapshotSchema.safeParse({ ...validSnapshot, asOfMs: ts }).success).toBe(false);
      expect(
        replayTimelineSchema.safeParse({
          ...validTimeline,
          entries: [{ ...validTimeline.entries[0], tsMs: ts }],
        }).success
      ).toBe(false);
    }
  });

  it('rejects negative durations, counts, invalid states, and legacy aliases', () => {
    // Missing required counts
    expect(replaySnapshotSchema.safeParse({ ...validSnapshot, counts: { waiting: 0 } }).success).toBe(false);
    // Negative count
    expect(replaySnapshotSchema.safeParse({ ...validSnapshot, counts: { ...validSnapshot.counts, unknown: -1 } }).success).toBe(false);
    // Negative elapsedMin
    expect(replaySnapshotSchema.safeParse({ ...validSnapshot, cases: [{ ...validSnapshot.cases[0], elapsedMin: -1 }] }).success).toBe(false);
    // Negative percentile
    expect(riskResponseSchema.safeParse({ ...validRiskResponse, risks: [{ ...validRiskResponse.risks[0], p75: -1 }] }).success).toBe(false);
    // Invalid risk level
    expect(riskResponseSchema.safeParse({ ...validRiskResponse, risks: [{ ...validRiskResponse.risks[0], level: 'critical' }] }).success).toBe(false);
    // Raw array instead of canonical envelope
    expect(riskResponseSchema.safeParse(validRiskResponse.risks).success).toBe(false);
    // Legacy timeline property
    expect(replayTimelineSchema.safeParse({ ...validTimeline, timeline: validTimeline.entries }).success).toBe(false);
  });

  it('strictly validates query parameters via parseQuery', () => {
    expect(parseQuery(new URLSearchParams({ asOfMs: '0' }), riskQuerySchema)).toEqual({ asOfMs: 0 });
    expect(parseQuery(new URLSearchParams({ asOfMs: '1789240140000' }), riskQuerySchema)).toEqual({ asOfMs: 1789240140000 });
    expect(parseQuery(new URLSearchParams({ cursor: '100' }), replayQuerySchema)).toEqual({ cursor: 100 });
    expect(parseQuery(new URLSearchParams(), replayQuerySchema)).toEqual({});

    // Blank or malformed values
    expect(() => parseQuery(new URLSearchParams({ asOfMs: '' }), riskQuerySchema)).toThrow();
    expect(() => parseQuery(new URLSearchParams({ asOfMs: '1.5' }), riskQuerySchema)).toThrow();
    expect(() => parseQuery(new URLSearchParams({ asOfMs: String(Number.MAX_SAFE_INTEGER + 1) }), riskQuerySchema)).toThrow();
    expect(() => parseQuery(new URLSearchParams({ cursor: '1.5' }), replayQuerySchema)).toThrow();

    // Repeated query parameters
    expect(() => parseQuery(new URLSearchParams('asOfMs=100&asOfMs=200'), riskQuerySchema)).toThrow();
    expect(() => parseQuery(new URLSearchParams('cursor=100&cursor=200'), replayQuerySchema)).toThrow();

    // Unexpected query parameters
    expect(() => parseQuery(new URLSearchParams('asOfMs=100&unexpected=1'), riskQuerySchema)).toThrow();
    expect(() => parseQuery(new URLSearchParams('cursor=100&unexpected=1'), replayQuerySchema)).toThrow();
  });
});
