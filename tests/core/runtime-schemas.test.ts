import { describe, expect, it } from 'vitest';
import {
  findingSchema, riskQuerySchema, replayQuerySchema, riskResponseSchema,
  replaySnapshotSchema, replayTimelineSchema,
  type Finding, type RiskResponse, type ReplaySnapshot, type ReplayTimeline,
} from '../../src/contracts';
import { parseQuery } from '../../src/server/http';

const finding: Finding = {
  id: 'F', datasetId: 'D', kind: 'observation', title: 'Observed wait',
  value: 0, unit: 'minutes', sampleSize: 1, method: 'Observed events',
  filter: { site: 'S' }, caseIds: ['C'], eventIds: ['E'], ruleIds: [],
  limitations: [], recommendation: 'Inspect evidence', quality: 'complete',
};
const response: RiskResponse = {
  asOfMs: 1000, trainingCutoffMs: 999,
  risks: [{ caseId: 'C', asOfMs: 1000, state: 'waiting', activity: 'A',
    level: 'unknown', elapsedMin: 0, p75: null, p90: null, sampleSize: 0,
    cohort: 'No eligible history', historicalCaseIds: [], eventIds: ['E'],
    limitations: ['Insufficient cohort'] }],
  findings: [finding], limitations: [],
};
const snapshot: ReplaySnapshot = {
  datasetId: 'D', asOfMs: 0,
  counts: { waiting: 0, processing: 0, completed: 0, unknown: 1 },
  cases: [{ caseId: 'C', state: 'unknown', activities: [], elapsedMin: null,
    eventIds: [], limitations: ['No events'] }], risks: [],
};
const timeline: ReplayTimeline = {
  datasetId: 'D', minMs: 0, maxMs: 0,
  entries: [{ tsMs: 0, kind: 'opened', caseId: 'C', eventId: null, stepInstance: null }],
};

describe('C11 canonical runtime evidence', () => {
  it('validates complete Finding evidence without losing null or measured zero', () => {
    expect(findingSchema.parse(finding)).toEqual(finding);
    expect(findingSchema.parse({ ...finding, value: null, quality: 'unknown', sampleSize: 0 }).value).toBeNull();
  });
  it.each([null, {}, { ...finding, eventIds: [12] }, { ...finding, sampleSize: -1 },
    { ...finding, sampleSize: 1.5 }, { ...finding, value: Infinity },
    { ...finding, quality: 'invalid' }, { ...finding, code: 'legacy' }])(
    'rejects malformed Finding instead of a type-only custom schema: %j', invalid => {
      expect(findingSchema.safeParse(invalid).success).toBe(false);
      expect(riskResponseSchema.safeParse({ ...response, findings: [invalid] }).success).toBe(false);
    });
  it('round-trips canonical risk/replay payloads and null timelines', () => {
    expect(riskResponseSchema.parse(response)).toEqual(response);
    expect(replaySnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(replayTimelineSchema.parse(timeline)).toEqual(timeline);
    expect(replayTimelineSchema.parse({ ...timeline, minMs: null, maxMs: null, entries: [] }).minMs).toBeNull();
  });
  it.each([0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN])('rejects invalid response timestamp %s', ts => {
    expect(riskResponseSchema.safeParse({ ...response, asOfMs: ts }).success).toBe(false);
    expect(riskResponseSchema.safeParse({ ...response, trainingCutoffMs: ts }).success).toBe(false);
    expect(riskResponseSchema.safeParse({ ...response, risks: [{ ...response.risks[0], asOfMs: ts }] }).success).toBe(false);
    expect(replaySnapshotSchema.safeParse({ ...snapshot, asOfMs: ts }).success).toBe(false);
    expect(replayTimelineSchema.safeParse({ ...timeline, entries: [{ ...timeline.entries[0], tsMs: ts }] }).success).toBe(false);
  });
  it('rejects malformed nested counts, durations, states and legacy payloads', () => {
    expect(replaySnapshotSchema.safeParse({ ...snapshot, counts: { waiting: 0 } }).success).toBe(false);
    expect(replaySnapshotSchema.safeParse({ ...snapshot, counts: { ...snapshot.counts, unknown: -1 } }).success).toBe(false);
    expect(replaySnapshotSchema.safeParse({ ...snapshot, cases: [{ ...snapshot.cases[0], elapsedMin: -1 }] }).success).toBe(false);
    expect(riskResponseSchema.safeParse({ ...response, risks: [{ ...response.risks[0], p75: -1 }] }).success).toBe(false);
    expect(riskResponseSchema.safeParse({ ...response, risks: [{ ...response.risks[0], level: 'danger' }] }).success).toBe(false);
    expect(riskResponseSchema.safeParse(response.risks).success).toBe(false);
    expect(replayTimelineSchema.safeParse({ ...timeline, timeline: timeline.entries }).success).toBe(false);
  });
});

describe('C10/C11 query validation boundary for route adoption', () => {
  it.each(['0', '1789240140000', '-1'])('preserves canonical integer timestamp %s', value => {
    expect(parseQuery(new URLSearchParams({ asOfMs: value }), riskQuerySchema)).toEqual({ asOfMs: Number(value) });
    expect(parseQuery(new URLSearchParams({ cursor: value }), replayQuerySchema)).toEqual({ cursor: Number(value) });
  });
  it('distinguishes absent optional cursor from an explicitly blank cursor', () => {
    expect(parseQuery(new URLSearchParams(), replayQuerySchema)).toEqual({});
    expect(() => parseQuery(new URLSearchParams(), riskQuerySchema)).toThrow();
    expect(riskQuerySchema.safeParse({ asOfMs: null }).success).toBe(false);
    expect(riskQuerySchema.safeParse({ asOfMs: false }).success).toBe(false);
  });
  it.each(['', ' ', '1.5', '9007199254740992', 'Infinity', 'NaN', '0x10', '1e3'])('rejects malformed query timestamp %j', value => {
    expect(() => parseQuery(new URLSearchParams({ asOfMs: value }), riskQuerySchema)).toThrow();
    expect(() => parseQuery(new URLSearchParams({ cursor: value }), replayQuerySchema)).toThrow();
  });
  it.each(['asOfMs=1&asOfMs=2', 'asOfMs=1&asOfMs=1', 'asOfMs=1&unexpected=yes'])('rejects repeated/unsupported risk query %s', query => {
    expect(() => parseQuery(new URLSearchParams(query), riskQuerySchema)).toThrow();
  });
  it.each(['cursor=1&cursor=2', 'cursor=1&cursor=1', 'cursor=1&unexpected=yes'])('rejects repeated/unsupported replay query %s', query => {
    expect(() => parseQuery(new URLSearchParams(query), replayQuerySchema)).toThrow();
  });
});
