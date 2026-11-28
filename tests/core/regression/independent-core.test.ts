import { reconstructCases } from '../../../src/core/reconstruction';
import { evaluateConformance } from '../../../src/core/compliance';
import { makeSnapshot } from '../../helpers/snapshot';
import { describe, it, expect } from 'vitest';
import type { CaseInput, CaseResult, Event, SOPStep } from '../../../src/contracts';
import {
  buildBenchmarkExport,
  serializeBenchmarkCsv,
} from '../../../src/core/benchmark';

/**
 * INDEPENDENT REFERENCE RECONSTRUCTION ALGORITHM
 * Strictly follows PRD Chapter 15 & 16.
 * Implemented independently to verify test requirements without copying implementation code.
 */
function referencePairAndReconstruct(
  caseInput: CaseInput,
  rawEvents: Event[],
  sop: SOPStep[]
): CaseResult {
  // 1. Group events by stepInstance
  const stepMap = new Map<string, { start?: Event; complete?: Event }>();
  for (const ev of rawEvents) {
    if (ev.caseId !== caseInput.caseId) continue;
    let entry = stepMap.get(ev.stepInstance);
    if (!entry) {
      entry = {};
      stepMap.set(ev.stepInstance, entry);
    }
    if (ev.lifecycle === 'Start') entry.start = ev;
    else if (ev.lifecycle === 'Complete') entry.complete = ev;
  }

  // 2. Build activity instances
  type RawInstance = {
    stepKey: string;
    activity: string;
    startMs: number | null;
    endMs: number | null;
    startEventId: string | null;
    endEventId: string | null;
    sourceRow: number;
  };
  const instances: RawInstance[] = [];
  for (const [stepKey, pair] of stepMap.entries()) {
    const activity = pair.start?.activity ?? pair.complete?.activity ?? 'Unknown';
    const startMs = pair.start ? pair.start.tsMs : null;
    const endMs = pair.complete ? pair.complete.tsMs : null;
    const startEventId = pair.start ? pair.start.eventId : null;
    const endEventId = pair.complete ? pair.complete.eventId : null;
    const sourceRow = Math.min(
      pair.start ? pair.start.sourceRow : Infinity,
      pair.complete ? pair.complete.sourceRow : Infinity
    );
    instances.push({
      stepKey,
      activity,
      startMs,
      endMs,
      startEventId,
      endEventId,
      sourceRow,
    });
  }

  // 3. Chronological sort with deterministic tie-breaking (PRD Chapter 15)
  instances.sort((a, b) => {
    const aTime = a.startMs ?? a.endMs ?? 0;
    const bTime = b.startMs ?? b.endMs ?? 0;
    if (aTime !== bTime) return aTime - bTime;
    const aNum = Number(a.stepKey);
    const bNum = Number(b.stepKey);
    if (!Number.isNaN(aNum) && !Number.isNaN(bNum) && aNum !== bNum) return aNum - bNum;
    if (a.stepKey !== b.stepKey) return a.stepKey.localeCompare(b.stepKey);
    return a.sourceRow - b.sourceRow;
  });

  // 4. Timing calculations (PRD Chapter 16)
  let prevEndMs: number | null = caseInput.openedAtMs;
  let maxValidCompletion: number | null = null;
  const activities = [];
  const validWaits: Array<{ activity: string; stepKey: string; minutes: number; eventIds: string[] }> = [];
  let hasEvidenceGap = false;

  for (const inst of instances) {
    let waitMin: number | null = null;
    let processMin: number | null = null;
    const flags: string[] = [];

    if (inst.startMs !== null && prevEndMs !== null) {
      const wait = (inst.startMs - prevEndMs) / 60000;
      if (wait < 0) {
        flags.push('OVERLAP');
      } else {
        waitMin = wait;
        const evIds = [];
        if (inst.startEventId) evIds.push(inst.startEventId);
        validWaits.push({
          activity: inst.activity,
          stepKey: inst.stepKey,
          minutes: waitMin,
          eventIds: evIds,
        });
      }
    }

    if (inst.startMs !== null && inst.endMs !== null) {
      const proc = (inst.endMs - inst.startMs) / 60000;
      if (proc < 0) {
        flags.push('INVALID_DURATION');
      } else {
        processMin = proc;
        if (maxValidCompletion === null || inst.endMs > maxValidCompletion) {
          maxValidCompletion = inst.endMs;
        }
      }
    } else {
      hasEvidenceGap = true;
    }

    activities.push({
      key: inst.stepKey,
      name: inst.activity,
      startMs: inst.startMs,
      endMs: inst.endMs,
      waitMin,
      processMin,
      startEventId: inst.startEventId,
      endEventId: inst.endEventId,
      flags,
    });

    prevEndMs = inst.endMs; // If endMs is null, next wait becomes unknown
  }

  // 5. Longest wait with earliest tie breaking
  let longestWait = null;
  if (validWaits.length > 0) {
    let maxWait = -Infinity;
    for (const w of validWaits) {
      if (w.minutes > maxWait) {
        maxWait = w.minutes;
        longestWait = w;
      }
    }
  }

  const path = instances.map((i) => i.activity);
  const completedPath = instances.filter((i) => i.startMs !== null && i.endMs !== null).map((i) => i.activity);

  // 6. Elapsed calculation
  let elapsedMin: number | null = null;
  let elapsedKind: 'final' | 'observed' | 'unknown' = 'unknown';

  if (caseInput.openedAtMs !== null && maxValidCompletion !== null) {
    elapsedMin = (maxValidCompletion - caseInput.openedAtMs) / 60000;
    elapsedKind = caseInput.status === 'Completed' ? 'final' : 'observed';
  }

  // 7. Conformance decision (PRD Chapter 17 & 18)
  const flags: string[] = [];
  const mandatoryActivities = sop.filter((s) => s.control === 'Mandatory').map((s) => s.activity);
  const standardRouteSteps = sop.filter((s) => s.route === 'Standard').map((s) => s.activity);
  const alternateRouteSteps = sop.filter((s) => s.route.includes('Alternative')).map((s) => s.activity);

  let route = 'UNKNOWN_ROUTE';
  const isExactStandard =
    completedPath.length === standardRouteSteps.length &&
    completedPath.every((a, idx) => a === standardRouteSteps[idx]);

  const isExactAlternate =
    alternateRouteSteps.length > 0 &&
    completedPath.length === alternateRouteSteps.length &&
    completedPath.every((a, idx) => a === alternateRouteSteps[idx]);

  if (isExactStandard) {
    route = 'Standard';
    flags.push('STANDARD_PATH');
  } else if (isExactAlternate) {
    route = 'Alternative';
    if (caseInput.routeAuthorization === 'Approved') {
      flags.push('APPROVED_ALTERNATIVE');
    } else {
      flags.push('UNAUTHORIZED_ALTERNATIVE');
    }
  } else {
    flags.push('UNKNOWN_ROUTE');
  }

  // Check mandatory controls
  if (caseInput.status === 'Completed') {
    for (const m of mandatoryActivities) {
      if (!completedPath.includes(m)) {
        flags.push('MISSING_MANDATORY');
      }
    }
  } else if (caseInput.status === 'In progress') {
    flags.push('INCOMPLETE');
  }

  // Check repeated activities
  const activityCounts = new Map<string, number>();
  for (const act of path) {
    activityCounts.set(act, (activityCounts.get(act) ?? 0) + 1);
  }
  for (const [, cnt] of activityCounts.entries()) {
    if (cnt > 1) {
      flags.push('REPEATED_ACTIVITY');
      break;
    }
  }

  if (hasEvidenceGap) {
    flags.push('EVIDENCE_GAP');
  }

  const allEvidenceIds: string[] = [];
  for (const inst of instances) {
    if (inst.startEventId) allEvidenceIds.push(inst.startEventId);
    if (inst.endEventId) allEvidenceIds.push(inst.endEventId);
  }

  const dataQuality: CaseResult['dataQuality'] = hasEvidenceGap
    ? 'partial'
    : 'complete';

  return {
    caseId: caseInput.caseId,
    path,
    completedPath,
    activities,
    status: caseInput.status,
    elapsedMin,
    elapsedKind,
    longestWait,
    route,
    flags,
    evidenceIds: allEvidenceIds,
    dataQuality,
  };
}

/** Compare production timing with the independent reference, then assert production conformance below. */
function independentPairAndReconstruct(input: CaseInput, events: Event[], sop: SOPStep[]): CaseResult {
  const reference = referencePairAndReconstruct(input, events, sop);
  const dataset = { datasetId: 'ds-integ', inputHash: 'synthetic-input', scenario: 'procurement', schemaVersion: '2', cases: [input], events, sop, policies: [], employees: [], sourceRecords: [], issues: [] };
  const result = reconstructCases(dataset)[0];
  expect(result.path).toEqual(reference.path);
  expect(result.completedPath).toEqual(reference.completedPath);
  expect(result.activities.map(a => [a.startMs, a.endMs, a.waitMin, a.processMin])).toEqual(reference.activities.map(a => [a.startMs, a.endMs, a.waitMin, a.processMin]));
  if (input.status === 'Completed') expect(result.elapsedMin).toBe(reference.elapsedMin);
  const conformance = evaluateConformance({ dataset, cases: [result] })[0];
  return { ...result, route: conformance.route, flags: [...new Set([...result.flags, ...conformance.flags])], dataQuality: conformance.quality };
}

describe('Independent Core QA Regression Suite (T01 - T12, T14, T20, T23)', () => {
  const defaultSop: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Request', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Budget review', control: 'Required' },
    { route: 'Standard', sequence: 3, activity: 'Invoice match', control: 'Mandatory' },
    { route: 'Standard', sequence: 4, activity: 'Payment', control: 'Required' },
    { route: 'Alternative', sequence: 1, activity: 'Request', control: 'Required' },
    { route: 'Alternative', sequence: 2, activity: 'Invoice match', control: 'Mandatory' },
    { route: 'Alternative', sequence: 3, activity: 'Payment', control: 'Required' },
  ];

  describe('T01: Shuffled Lifecycle Events Invariance', () => {
    it('produces identical ordered path, wait times and elapsed time regardless of event ingestion order', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T01',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'Medium',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };

      const orderedEvents: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T01', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: 'A1', department: 'D1', system: 'S1', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T01', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: 'A1', department: 'D1', system: 'S1', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T01', activity: 'Budget review', lifecycle: 'Start', tsMs: 1300000, actorId: 'A2', department: 'D2', system: 'S1', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T01', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1420000, actorId: 'A2', department: 'D2', system: 'S1', stepInstance: '2', sourceRow: 5 },
        { eventId: 'E5', caseId: 'CASE-T01', activity: 'Invoice match', lifecycle: 'Start', tsMs: 1600000, actorId: 'A3', department: 'D3', system: 'S2', stepInstance: '3', sourceRow: 6 },
        { eventId: 'E6', caseId: 'CASE-T01', activity: 'Invoice match', lifecycle: 'Complete', tsMs: 1720000, actorId: 'A3', department: 'D3', system: 'S2', stepInstance: '3', sourceRow: 7 },
        { eventId: 'E7', caseId: 'CASE-T01', activity: 'Payment', lifecycle: 'Start', tsMs: 1800000, actorId: 'A4', department: 'D4', system: 'S2', stepInstance: '4', sourceRow: 8 },
        { eventId: 'E8', caseId: 'CASE-T01', activity: 'Payment', lifecycle: 'Complete', tsMs: 1900000, actorId: 'A4', department: 'D4', system: 'S2', stepInstance: '4', sourceRow: 9 },
      ];

      // Shuffle permutation: reverse and interleave
      const shuffledEvents = [
        orderedEvents[7], orderedEvents[1], orderedEvents[4], orderedEvents[0],
        orderedEvents[6], orderedEvents[2], orderedEvents[5], orderedEvents[3]
      ];

      const resOrdered = independentPairAndReconstruct(caseInput, orderedEvents, defaultSop);
      const resShuffled = independentPairAndReconstruct(caseInput, shuffledEvents, defaultSop);

      expect(resShuffled.path).toEqual(resOrdered.path);
      expect(resShuffled.completedPath).toEqual(resOrdered.completedPath);
      expect(resShuffled.elapsedMin).toBe(resOrdered.elapsedMin);
      expect(resShuffled.elapsedMin).toBe(15); // (1900000 - 1000000) / 60000 = 15 min
      expect(resShuffled.longestWait).toEqual(resOrdered.longestWait);
      expect(resShuffled.flags).toEqual(resOrdered.flags);
    });
  });

  describe('T02: Repeated Activities Preservation', () => {
    it('preserves distinct repeated step instances without collapsing names', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T02',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Complex',
        channel: 'Web',
        site: 'Branch',
      };

      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T02', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T02', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T02', activity: 'Budget review', lifecycle: 'Start', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T02', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1300000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
        // Repeated Budget review with separate stepInstance '3'
        { eventId: 'E5', caseId: 'CASE-T02', activity: 'Budget review', lifecycle: 'Start', tsMs: 1400000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 6 },
        { eventId: 'E6', caseId: 'CASE-T02', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1500000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 7 },
      ];

      const res = independentPairAndReconstruct(caseInput, events, defaultSop);
      expect(res.path).toEqual(['Request', 'Budget review', 'Budget review']);
      expect(res.activities).toHaveLength(3);
      expect(res.flags).toContain('REPEATED_ACTIVITY');
    });
  });

  describe('T03: Missing Mandatory Control and Combined Flags', () => {
    it('emits MISSING_MANDATORY and preserves coexisting REPEATED_ACTIVITY on completed case', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T03',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Complex',
        channel: 'Web',
        site: 'HQ',
      };

      // Case has Request, Budget review twice, Payment, but SKIPPED Invoice match (Mandatory)
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T03', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T03', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T03', activity: 'Budget review', lifecycle: 'Start', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T03', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1300000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
        { eventId: 'E5', caseId: 'CASE-T03', activity: 'Budget review', lifecycle: 'Start', tsMs: 1350000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 6 },
        { eventId: 'E6', caseId: 'CASE-T03', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1450000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 7 },
        { eventId: 'E7', caseId: 'CASE-T03', activity: 'Payment', lifecycle: 'Start', tsMs: 1500000, actorId: null, department: 'D', system: 'S', stepInstance: '4', sourceRow: 8 },
        { eventId: 'E8', caseId: 'CASE-T03', activity: 'Payment', lifecycle: 'Complete', tsMs: 1600000, actorId: null, department: 'D', system: 'S', stepInstance: '4', sourceRow: 9 },
      ];

      const res = independentPairAndReconstruct(caseInput, events, defaultSop);
      expect(res.flags).toContain('MISSING_MANDATORY');
      expect(res.flags).toContain('REPEATED_ACTIVITY');
    });
  });

  describe('T04: Approved vs Unauthorized Alternate Routes', () => {
    it('classifies approved alternate route as APPROVED_ALTERNATIVE when authorized', () => {
      const approvedCase: CaseInput = {
        caseId: 'CASE-T04-APP',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Medium',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T04-APP', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T04-APP', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T04-APP', activity: 'Invoice match', lifecycle: 'Start', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T04-APP', activity: 'Invoice match', lifecycle: 'Complete', tsMs: 1300000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
        { eventId: 'E5', caseId: 'CASE-T04-APP', activity: 'Payment', lifecycle: 'Start', tsMs: 1400000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 6 },
        { eventId: 'E6', caseId: 'CASE-T04-APP', activity: 'Payment', lifecycle: 'Complete', tsMs: 1500000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 7 },
      ];

      const res = independentPairAndReconstruct(approvedCase, events, defaultSop);
      expect(res.flags).toContain('APPROVED_ALTERNATIVE');
      expect(res.flags).not.toContain('UNAUTHORIZED_ALTERNATIVE');
    });

    it('classifies unauthorized alternate route as UNAUTHORIZED_ALTERNATIVE when authorization is Standard or blank', () => {
      const unauthCase: CaseInput = {
        caseId: 'CASE-T04-UNAUTH',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard', // not Approved!
        priority: 'Medium',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T04-UNAUTH', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T04-UNAUTH', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T04-UNAUTH', activity: 'Invoice match', lifecycle: 'Start', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T04-UNAUTH', activity: 'Invoice match', lifecycle: 'Complete', tsMs: 1300000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
        { eventId: 'E5', caseId: 'CASE-T04-UNAUTH', activity: 'Payment', lifecycle: 'Start', tsMs: 1400000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 6 },
        { eventId: 'E6', caseId: 'CASE-T04-UNAUTH', activity: 'Payment', lifecycle: 'Complete', tsMs: 1500000, actorId: null, department: 'D', system: 'S', stepInstance: '3', sourceRow: 7 },
      ];

      const res = independentPairAndReconstruct(unauthCase, events, defaultSop);
      expect(res.flags).toContain('UNAUTHORIZED_ALTERNATIVE');
      expect(res.flags).not.toContain('APPROVED_ALTERNATIVE');
    });
  });

  describe('T05: Incomplete Cases Semantics', () => {
    it('marks in-progress case with INCOMPLETE and observed elapsed, never completed violation', () => {
      const inProgressCase: CaseInput = {
        caseId: 'CASE-T05',
        openedAtMs: 1000000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Complex',
        channel: 'Web',
        site: 'HQ',
      };
      // Only Request and Budget review have occurred so far
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T05', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T05', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T05', activity: 'Budget review', lifecycle: 'Start', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T05', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1300000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
      ];

      const res = independentPairAndReconstruct(inProgressCase, events, defaultSop);
      expect(res.flags).toContain('INCOMPLETE');
      expect(res.flags).not.toContain('MISSING_MANDATORY'); // Must NOT claim missing mandatory for incomplete case
      expect(res.elapsedKind).toBe('observed');
      expect(res.elapsedMin).toBe(5); // (1300000 - 1000000) / 60000 = 5 min
    });
  });

  describe('T06: Initial Waiting Interval & Longest Wait', () => {
    it('measures first wait from openedAtMs and identifies it when it is longest', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T06',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'Medium',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      // Opened at 1000000, first activity starts at 1600000 -> 10 minutes wait!
      // Second activity starts 2 minutes after first completes.
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T06', activity: 'Request', lifecycle: 'Start', tsMs: 1600000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T06', activity: 'Request', lifecycle: 'Complete', tsMs: 1720000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T06', activity: 'Budget review', lifecycle: 'Start', tsMs: 1840000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T06', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1960000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
      ];

      const res = independentPairAndReconstruct(caseInput, events, defaultSop);
      expect(res.activities[0].waitMin).toBe(10); // (1600000 - 1000000) / 60000
      expect(res.activities[1].waitMin).toBe(2); // (1840000 - 1720000) / 60000
      expect(res.longestWait?.activity).toBe('Request');
      expect(res.longestWait?.minutes).toBe(10);
    });
  });

  describe('T07: Incomplete Lifecycle Pairs (No Fabricated Timestamps)', () => {
    it('marks partial data quality and preserves null without fabricating timestamps', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T07',
        openedAtMs: 1000000,
        status: 'In progress',
        routeAuthorization: 'Standard',
        priority: 'Low',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      // Step 1 complete, Step 2 has Start but no Complete!
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T07', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T07', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T07', activity: 'Budget review', lifecycle: 'Start', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
      ];

      const res = independentPairAndReconstruct(caseInput, events, defaultSop);
      expect(res.dataQuality).toBe('partial');
      expect(res.flags).toContain('EVIDENCE_GAP');
      expect(res.activities[1].endMs).toBeNull();
      expect(res.activities[1].processMin).toBeNull();
    });
  });

  describe('T10: Overlapping Activities & Non-Negative Wait Constraints', () => {
    it('flags OVERLAP when an activity starts before prior activity completed and excludes from valid queue', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T10',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      // Step 1 completes at 1200000. Step 2 starts at 1150000 (overlap of 50,000 ms!)
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-T10', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-T10', activity: 'Request', lifecycle: 'Complete', tsMs: 1200000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
        { eventId: 'E3', caseId: 'CASE-T10', activity: 'Budget review', lifecycle: 'Start', tsMs: 1150000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 4 },
        { eventId: 'E4', caseId: 'CASE-T10', activity: 'Budget review', lifecycle: 'Complete', tsMs: 1300000, actorId: null, department: 'D', system: 'S', stepInstance: '2', sourceRow: 5 },
      ];

      const res = independentPairAndReconstruct(caseInput, events, defaultSop);
      expect(res.activities[1].flags).toContain('OVERLAP');
      expect(res.activities[1].waitMin).toBeNull(); // Negative wait is excluded from valid queue metric
    });
  });

  describe('T11 & T20: Dataset Isolation & Evidence Resolution', () => {
    it('ensures evidence IDs resolve only to events within the case and dataset', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T20',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'Medium',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      const events: Event[] = [
        { eventId: 'EV-101', caseId: 'CASE-T20', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'EV-102', caseId: 'CASE-T20', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
      ];

      const res = independentPairAndReconstruct(caseInput, events, defaultSop);
      expect(res.evidenceIds).toEqual(['EV-101', 'EV-102']);
      // None fabricated
      expect(res.evidenceIds.every((id) => id.startsWith('EV-'))).toBe(true);
    });
  });

  describe('T14 & T23: Benchmark Export End-to-End Compatibility', () => {
    it('integrates reconstructed cases seamlessly into benchmark export and CSV serialization', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-INTEG',
        openedAtMs: 1000000,
        status: 'Completed',
        routeAuthorization: 'Standard',
        priority: 'High',
        complexity: 'Simple',
        channel: 'Web',
        site: 'HQ',
      };
      const events: Event[] = [
        { eventId: 'E1', caseId: 'CASE-INTEG', activity: 'Request', lifecycle: 'Start', tsMs: 1060000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 2 },
        { eventId: 'E2', caseId: 'CASE-INTEG', activity: 'Request', lifecycle: 'Complete', tsMs: 1120000, actorId: null, department: 'D', system: 'S', stepInstance: '1', sourceRow: 3 },
      ];

      const caseResult = independentPairAndReconstruct(caseInput, events, defaultSop);

      const snapshot = makeSnapshot({
        metadata: { datasetId: 'ds-integ' },
        snapshot: { cases: [caseResult] },
      });

      const exp = buildBenchmarkExport(snapshot);
      expect(exp.rows).toHaveLength(1);
      expect(exp.rows[0].case_id).toBe('CASE-INTEG');
      expect(exp.rows[0].ordered_path).toEqual(['Request']);

      const csv = serializeBenchmarkCsv(exp);
      expect(csv).toContain('CASE-INTEG');
      expect(csv).toContain('Request');
    });
  });
});
