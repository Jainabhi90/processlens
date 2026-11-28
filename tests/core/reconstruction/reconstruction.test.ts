import { describe, it, expect } from 'vitest';
import type { CaseInput, Event } from '../../../src/contracts';
import {
  reconstructLifecycle,
  reconstructCase,
  pairLifecycleEvents,
  compareActivityInstances,
  calculateCaseTiming,
} from '../../../src/core/reconstruction';

describe('AB-03: Lifecycle Reconstruction and Timing', () => {
  // Base timestamp for tests: 2026-01-01 09:00:00 IST (UTC 03:30:00)
  const T0900 = 1767238200000;
  const T0910 = T0900 + 10 * 60000;
  const T0915 = T0900 + 15 * 60000;
  const T0920 = T0900 + 20 * 60000;
  const T0930 = T0900 + 30 * 60000;
  const T0940 = T0900 + 40 * 60000;
  const T0945 = T0900 + 45 * 60000;
  const T0950 = T0900 + 50 * 60000;
  const T0955 = T0900 + 55 * 60000;
  const T1000 = T0900 + 60 * 60000;
  const T1005 = T0900 + 65 * 60000;
  const T1025 = T0900 + 85 * 60000;
  const T1030 = T0900 + 90 * 60000;
  const T1040 = T0900 + 100 * 60000;

  // Section 8: Independent Worked Fixture
  describe('Section 8: Independent Worked Fixture', () => {
    const caseCompleted: CaseInput = {
      caseId: 'CASE-WORKED-1',
      openedAtMs: T0900,
      status: 'Completed',
      routeAuthorization: 'Approved',
      priority: 'Normal',
      complexity: 'Medium',
      channel: 'Web',
      site: 'HQ',
    };

    const caseInProgress: CaseInput = {
      ...caseCompleted,
      caseId: 'CASE-WORKED-2',
      status: 'In progress',
    };

    const workedEvents: Event[] = [
      // Request: 09:10 - 09:20
      {
        eventId: 'EV-01',
        caseId: 'CASE-WORKED-1',
        activity: 'Request',
        lifecycle: 'Start',
        tsMs: T0910,
        actorId: 'ACT-1',
        department: 'Sales',
        system: 'ERP',
        stepInstance: '1',
        sourceRow: 1,
      },
      {
        eventId: 'EV-02',
        caseId: 'CASE-WORKED-1',
        activity: 'Request',
        lifecycle: 'Complete',
        tsMs: T0920,
        actorId: 'ACT-1',
        department: 'Sales',
        system: 'ERP',
        stepInstance: '1',
        sourceRow: 2,
      },
      // Budget review: 09:50 - 10:00
      {
        eventId: 'EV-03',
        caseId: 'CASE-WORKED-1',
        activity: 'Budget review',
        lifecycle: 'Start',
        tsMs: T0950,
        actorId: 'ACT-2',
        department: 'Finance',
        system: 'ERP',
        stepInstance: '2',
        sourceRow: 3,
      },
      {
        eventId: 'EV-04',
        caseId: 'CASE-WORKED-1',
        activity: 'Budget review',
        lifecycle: 'Complete',
        tsMs: T1000,
        actorId: 'ACT-2',
        department: 'Finance',
        system: 'ERP',
        stepInstance: '2',
        sourceRow: 4,
      },
      // Supplier selection: 10:05 - 10:25
      {
        eventId: 'EV-05',
        caseId: 'CASE-WORKED-1',
        activity: 'Supplier selection',
        lifecycle: 'Start',
        tsMs: T1005,
        actorId: 'ACT-3',
        department: 'Procurement',
        system: 'ERP',
        stepInstance: '3',
        sourceRow: 5,
      },
      {
        eventId: 'EV-06',
        caseId: 'CASE-WORKED-1',
        activity: 'Supplier selection',
        lifecycle: 'Complete',
        tsMs: T1025,
        actorId: 'ACT-3',
        department: 'Procurement',
        system: 'ERP',
        stepInstance: '3',
        sourceRow: 6,
      },
      // Purchase order: 10:30 - 10:40
      {
        eventId: 'EV-07',
        caseId: 'CASE-WORKED-1',
        activity: 'Purchase order',
        lifecycle: 'Start',
        tsMs: T1030,
        actorId: 'ACT-4',
        department: 'Procurement',
        system: 'ERP',
        stepInstance: '4',
        sourceRow: 7,
      },
      {
        eventId: 'EV-08',
        caseId: 'CASE-WORKED-1',
        activity: 'Purchase order',
        lifecycle: 'Complete',
        tsMs: T1040,
        actorId: 'ACT-4',
        department: 'Procurement',
        system: 'ERP',
        stepInstance: '4',
        sourceRow: 8,
      },
    ];

    it('reconstructs completed case matching Section 8 exact values', () => {
      const res = reconstructCase(caseCompleted, workedEvents);

      expect(res.elapsedMin).toBe(100);
      expect(res.elapsedKind).toBe('final');

      // Valid wait sum: 10 + 30 + 5 + 5 = 50 min
      const totalWait = res.activities.reduce((acc, a) => acc + (a.waitMin ?? 0), 0);
      expect(totalWait).toBe(50);

      // Processing sum: 10 + 10 + 20 + 10 = 50 min
      const totalProcess = res.activities.reduce((acc, a) => acc + (a.processMin ?? 0), 0);
      expect(totalProcess).toBe(50);

      // Longest wait: Budget review, 30 min
      expect(res.longestWait).not.toBeNull();
      expect(res.longestWait?.activity).toBe('Budget review');
      expect(res.longestWait?.stepKey).toBe('2');
      expect(res.longestWait?.minutes).toBe(30);
      expect(res.longestWait?.eventIds).toEqual(['EV-02', 'EV-03']);

      expect(res.path).toEqual([
        'Request',
        'Budget review',
        'Supplier selection',
        'Purchase order',
      ]);
      expect(res.completedPath).toEqual([
        'Request',
        'Budget review',
        'Supplier selection',
        'Purchase order',
      ]);
      expect(res.dataQuality).toBe('complete');
    });

    it('in-progress status produces observed elapsed', () => {
      const eventsForInProgress = workedEvents.map((e) => ({
        ...e,
        caseId: 'CASE-WORKED-2',
      }));
      const res = reconstructCase(caseInProgress, eventsForInProgress);

      expect(res.elapsedMin).toBe(100);
      expect(res.elapsedKind).toBe('observed');
      expect(res.flags).toContain('INCOMPLETE');
      expect(res.dataQuality).toBe('complete'); // Business status is independent of observed evidence completeness.
    });
  });

  // T01: Shuffled event order
  describe('T01: Shuffled event order invariance', () => {
    it('produces identical CaseResult regardless of event order', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T01',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'High',
        complexity: 'Low',
        channel: 'Portal',
        site: 'SiteA',
      };

      const orderedEvents: Event[] = [
        {
          eventId: 'E1',
          caseId: 'CASE-T01',
          activity: 'A',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D1',
          system: 'S1',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-T01',
          activity: 'A',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'D1',
          system: 'S1',
          stepInstance: '1',
          sourceRow: 2,
        },
        {
          eventId: 'E3',
          caseId: 'CASE-T01',
          activity: 'B',
          lifecycle: 'Start',
          tsMs: T0950,
          actorId: null,
          department: 'D2',
          system: 'S2',
          stepInstance: '2',
          sourceRow: 3,
        },
        {
          eventId: 'E4',
          caseId: 'CASE-T01',
          activity: 'B',
          lifecycle: 'Complete',
          tsMs: T1000,
          actorId: null,
          department: 'D2',
          system: 'S2',
          stepInstance: '2',
          sourceRow: 4,
        },
      ];

      const baseline = reconstructCase(caseInput, orderedEvents);

      // Reversed order
      const reversed = [...orderedEvents].reverse();
      const resReversed = reconstructCase(caseInput, reversed);
      expect(resReversed).toEqual(baseline);

      // Interleaved/shuffled order
      const shuffled = [orderedEvents[2], orderedEvents[0], orderedEvents[3], orderedEvents[1]];
      const resShuffled = reconstructCase(caseInput, shuffled);
      expect(resShuffled).toEqual(baseline);
    });
  });

  // T02: Multiple distinct repeated instances
  describe('T02: Repeated same activity distinct step instances', () => {
    it('preserves distinct repeated activity instances without collapsing', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T02',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'High',
        channel: 'Portal',
        site: 'SiteB',
      };

      const events: Event[] = [
        {
          eventId: 'E1',
          caseId: 'CASE-T02',
          activity: 'Approval',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'Legal',
          system: 'Sys',
          stepInstance: 'STEP-1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-T02',
          activity: 'Approval',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'Legal',
          system: 'Sys',
          stepInstance: 'STEP-1',
          sourceRow: 2,
        },
        {
          eventId: 'E3',
          caseId: 'CASE-T02',
          activity: 'Review',
          lifecycle: 'Start',
          tsMs: T0930,
          actorId: null,
          department: 'Audit',
          system: 'Sys',
          stepInstance: 'STEP-2',
          sourceRow: 3,
        },
        {
          eventId: 'E4',
          caseId: 'CASE-T02',
          activity: 'Review',
          lifecycle: 'Complete',
          tsMs: T0940,
          actorId: null,
          department: 'Audit',
          system: 'Sys',
          stepInstance: 'STEP-2',
          sourceRow: 4,
        },
        {
          eventId: 'E5',
          caseId: 'CASE-T02',
          activity: 'Approval',
          lifecycle: 'Start',
          tsMs: T0950,
          actorId: null,
          department: 'Finance',
          system: 'Sys',
          stepInstance: 'STEP-3',
          sourceRow: 5,
        },
        {
          eventId: 'E6',
          caseId: 'CASE-T02',
          activity: 'Approval',
          lifecycle: 'Complete',
          tsMs: T1000,
          actorId: null,
          department: 'Finance',
          system: 'Sys',
          stepInstance: 'STEP-3',
          sourceRow: 6,
        },
      ];

      const res = reconstructCase(caseInput, events);

      expect(res.path).toEqual(['Approval', 'Review', 'Approval']);
      expect(res.completedPath).toEqual(['Approval', 'Review', 'Approval']);
      expect(res.activities).toHaveLength(3);
      expect(res.activities[0].key).toBe('STEP-1');
      expect(res.activities[2].key).toBe('STEP-3');

      expect(res.flags).toContain('REPEATED_ACTIVITY');
      expect(res.activities[0].flags).toContain('REPEATED_ACTIVITY');
      expect(res.activities[2].flags).toContain('REPEATED_ACTIVITY');
      expect(res.activities[1].flags).not.toContain('REPEATED_ACTIVITY');
    });
  });

  // T06: Initial wait is longest
  describe('T06: Initial wait is longest', () => {
    it('correctly evaluates first activity as longest wait with source event IDs', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T06',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Opened 09:00, Start at 09:45 -> wait 45 min
        {
          eventId: 'E1',
          caseId: 'CASE-T06',
          activity: 'First Step',
          lifecycle: 'Start',
          tsMs: T0945,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-T06',
          activity: 'First Step',
          lifecycle: 'Complete',
          tsMs: T0950,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
        // Second Step starts 09:55 -> wait 5 min from 09:50
        {
          eventId: 'E3',
          caseId: 'CASE-T06',
          activity: 'Second Step',
          lifecycle: 'Start',
          tsMs: T0955,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '2',
          sourceRow: 3,
        },
        {
          eventId: 'E4',
          caseId: 'CASE-T06',
          activity: 'Second Step',
          lifecycle: 'Complete',
          tsMs: T1000,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '2',
          sourceRow: 4,
        },
      ];

      const res = reconstructCase(caseInput, events);

      expect(res.activities[0].waitMin).toBe(45);
      expect(res.activities[1].waitMin).toBe(5);
      expect(res.longestWait).toEqual({
        activity: 'First Step',
        stepKey: '1',
        minutes: 45,
        eventIds: ['E1'],
      });
    });
  });

  // T07: Missing Start / Missing Complete / Unknown previous completion
  describe('T07: Missing Start and Complete events', () => {
    it('handles missing Start event without fabricating timestamps', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T07-1',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Only Complete event for step 1
        {
          eventId: 'E1',
          caseId: 'CASE-T07-1',
          activity: 'StepWithoutStart',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        // Step 2 has both Start and Complete
        {
          eventId: 'E2',
          caseId: 'CASE-T07-1',
          activity: 'Step2',
          lifecycle: 'Start',
          tsMs: T0930,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '2',
          sourceRow: 2,
        },
        {
          eventId: 'E3',
          caseId: 'CASE-T07-1',
          activity: 'Step2',
          lifecycle: 'Complete',
          tsMs: T0940,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '2',
          sourceRow: 3,
        },
      ];

      const res = reconstructCase(caseInput, events);

      expect(res.activities[0].startMs).toBeNull();
      expect(res.activities[0].startEventId).toBeNull();
      expect(res.activities[0].endMs).toBe(T0920);
      expect(res.activities[0].waitMin).toBeNull();
      expect(res.activities[0].processMin).toBeNull();
      expect(res.activities[0].flags).toContain('MISSING_START');

      // Step 2 has known previous completion (T0920) so waitMin is (T0930 - T0920)/60000 = 10 min
      expect(res.activities[1].waitMin).toBeNull(); // Missing Start invalidates the prior endpoint anchor.
      expect(res.activities[1].processMin).toBe(10);

      expect(res.path).toEqual(['StepWithoutStart', 'Step2']);
      expect(res.completedPath).toEqual(['Step2']);
      expect(res.flags).toContain('EVIDENCE_GAP');
      expect(res.dataQuality).toBe('partial');
    });

    it('handles missing Complete event and sets subsequent waiting to null', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-T07-2',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Step 1 only has Start
        {
          eventId: 'E1',
          caseId: 'CASE-T07-2',
          activity: 'StepWithoutEnd',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        // Step 2 has both Start and Complete
        {
          eventId: 'E2',
          caseId: 'CASE-T07-2',
          activity: 'Step2',
          lifecycle: 'Start',
          tsMs: T0930,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '2',
          sourceRow: 2,
        },
        {
          eventId: 'E3',
          caseId: 'CASE-T07-2',
          activity: 'Step2',
          lifecycle: 'Complete',
          tsMs: T0940,
          actorId: null,
          department: 'Ops',
          system: 'S',
          stepInstance: '2',
          sourceRow: 3,
        },
      ];

      const res = reconstructCase(caseInput, events);

      expect(res.activities[0].startMs).toBe(T0910);
      expect(res.activities[0].endMs).toBeNull();
      expect(res.activities[0].processMin).toBeNull();
      expect(res.activities[0].flags).toContain('MISSING_COMPLETE');

      // Subsequent activity wait is unknown because previous endMs is null
      expect(res.activities[1].waitMin).toBeNull();
      expect(res.activities[1].processMin).toBe(10);

      expect(res.completedPath).toEqual(['Step2']);
      expect(res.flags).toContain('EVIDENCE_GAP');
      expect(res.dataQuality).toBe('partial');
    });
  });

  // T10: Equal timestamps, overlap, zero durations, ties
  describe('T10: Equal timestamps, overlap and ties', () => {
    it('breaks ties deterministically using numeric step key then lexical then event ID', () => {
      const a1 = {
        key: '10',
        name: 'StepTen',
        startMs: T0900,
        endMs: T0910,
        waitMin: 0,
        processMin: 10,
        startEventId: 'E10',
        endEventId: null,
        flags: [],
      };
      const a2 = {
        key: '2',
        name: 'StepTwo',
        startMs: T0900,
        endMs: T0910,
        waitMin: 0,
        processMin: 10,
        startEventId: 'E2',
        endEventId: null,
        flags: [],
      };

      // Numeric comparison: 2 < 10
      expect(compareActivityInstances(a2, a1)).toBeLessThan(0);
      expect(compareActivityInstances(a1, a2)).toBeGreaterThan(0);

      // Lexical fallback when keys non-numeric
      const aLex1 = { ...a1, key: 'Alpha', startEventId: 'E1' };
      const aLex2 = { ...a2, key: 'Beta', startEventId: 'E2' };
      expect(compareActivityInstances(aLex1, aLex2)).toBeLessThan(0);

      // Event ID fallback when keys equal
      const aTie1 = { ...a1, key: 'Same', startEventId: 'EV-A' };
      const aTie2 = { ...a2, key: 'Same', startEventId: 'EV-B' };
      expect(compareActivityInstances(aTie1, aTie2)).toBeLessThan(0);
    });

    it('breaks longest-wait ties by choosing the earliest ordered activity', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-TIE',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Step 1: wait 20 min (09:20 - 09:00), proc 10 min (09:20 - 09:30)
        {
          eventId: 'E1',
          caseId: 'CASE-TIE',
          activity: 'Alpha',
          lifecycle: 'Start',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-TIE',
          activity: 'Alpha',
          lifecycle: 'Complete',
          tsMs: T0930,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
        // Step 2: wait 20 min (09:50 - 09:30), proc 10 min (09:50 - 10:00)
        {
          eventId: 'E3',
          caseId: 'CASE-TIE',
          activity: 'Beta',
          lifecycle: 'Start',
          tsMs: T0950,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '2',
          sourceRow: 3,
        },
        {
          eventId: 'E4',
          caseId: 'CASE-TIE',
          activity: 'Beta',
          lifecycle: 'Complete',
          tsMs: T1000,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '2',
          sourceRow: 4,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[0].waitMin).toBe(20);
      expect(res.activities[1].waitMin).toBe(20);
      // Tie goes to earliest ordered activity Alpha
      expect(res.longestWait?.activity).toBe('Alpha');
      expect(res.longestWait?.stepKey).toBe('1');
    });

    it('correctly handles zero duration and zero waiting without coercing to null', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-ZERO',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Starts exactly at case opening -> wait = 0
        // Completes at same millisecond -> process = 0
        {
          eventId: 'E1',
          caseId: 'CASE-ZERO',
          activity: 'InstantStep',
          lifecycle: 'Start',
          tsMs: T0900,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-ZERO',
          activity: 'InstantStep',
          lifecycle: 'Complete',
          tsMs: T0900,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[0].waitMin).toBe(0);
      expect(res.activities[0].processMin).toBe(0);
      expect(res.elapsedMin).toBe(0);
      expect(res.longestWait?.minutes).toBe(0);
    });

    it('detects negative processing and marks invalid dataQuality', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-NEG-PROC',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Start 09:20, Complete 09:10 -> negative processing duration
        {
          eventId: 'E1',
          caseId: 'CASE-NEG-PROC',
          activity: 'BadStep',
          lifecycle: 'Start',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-NEG-PROC',
          activity: 'BadStep',
          lifecycle: 'Complete',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[0].processMin).toBeNull(); // Invalid intervals are unknown, never measured negative work.
      expect(res.activities[0].flags).toContain('NEGATIVE_PROCESSING');
      expect(res.flags).toContain('NEGATIVE_PROCESSING');
      expect(res.completedPath).toEqual([]);
      expect(res.dataQuality).toBe('invalid');
    });

    it('detects overlapping activities and flags negative waiting', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-OVERLAP',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        // Step 1: 09:10 - 09:40
        {
          eventId: 'E1',
          caseId: 'CASE-OVERLAP',
          activity: 'Step1',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-OVERLAP',
          activity: 'Step1',
          lifecycle: 'Complete',
          tsMs: T0900 + 40 * 60000,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
        // Step 2 starts at 09:30 (before Step 1 completes at 09:40)
        {
          eventId: 'E3',
          caseId: 'CASE-OVERLAP',
          activity: 'Step2',
          lifecycle: 'Start',
          tsMs: T0930,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '2',
          sourceRow: 3,
        },
        {
          eventId: 'E4',
          caseId: 'CASE-OVERLAP',
          activity: 'Step2',
          lifecycle: 'Complete',
          tsMs: T0950,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '2',
          sourceRow: 4,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[1].waitMin).toBeNull(); // Overlap is flagged and excluded from measured waiting.
      expect(res.activities[1].flags).toContain('NEGATIVE_WAITING');
      expect(res.activities[1].flags).toContain('OVERLAP');
      expect(res.flags).toContain('OVERLAP');
      expect(res.flags).toContain('NEGATIVE_WAITING');
    });
  });

  // Additional Edge Cases
  describe('Additional Edge Cases', () => {
    it('detects activity name mismatch between Start and Complete', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-MISMATCH',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        {
          eventId: 'E1',
          caseId: 'CASE-MISMATCH',
          activity: 'StartName',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-MISMATCH',
          activity: 'EndNameMismatch',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[0].flags).toContain('ACTIVITY_MISMATCH');
      expect(res.completedPath).toEqual([]);
      expect(res.dataQuality).toBe('invalid');
    });

    it('detects conflicting lifecycle records for the same stepInstance', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-CONFLICT',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        {
          eventId: 'E1',
          caseId: 'CASE-CONFLICT',
          activity: 'Step',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-CONFLICT',
          activity: 'Step',
          lifecycle: 'Start',
          tsMs: T0915,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
        {
          eventId: 'E3',
          caseId: 'CASE-CONFLICT',
          activity: 'Step',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 3,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[0].flags).toContain('CONFLICTING_LIFECYCLE');
      expect(res.dataQuality).toBe('partial');
    });

    it('handles missing opening timestamp', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-NO-OPEN',
        openedAtMs: null,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const events: Event[] = [
        {
          eventId: 'E1',
          caseId: 'CASE-NO-OPEN',
          activity: 'Step1',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-NO-OPEN',
          activity: 'Step1',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
      ];

      const res = reconstructCase(caseInput, events);
      expect(res.activities[0].waitMin).toBeNull();
      expect(res.elapsedMin).toBeNull();
      expect(res.elapsedKind).toBe('unknown');
      expect(res.flags).toContain('UNKNOWN_OPENING_TIME');
      expect(res.flags).toContain('EVIDENCE_GAP');
      expect(res.dataQuality).toBe('partial');
    });

    it('handles empty event collection', () => {
      const caseInput: CaseInput = {
        caseId: 'CASE-EMPTY',
        openedAtMs: T0900,
        status: 'In progress',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const res = reconstructCase(caseInput, []);
      expect(res.path).toEqual([]);
      expect(res.completedPath).toEqual([]);
      expect(res.activities).toEqual([]);
      expect(res.elapsedMin).toBeNull();
      expect(res.elapsedKind).toBe('unknown');
      expect(res.longestWait).toBeNull();
      expect(res.dataQuality).toBe('partial');
    });

    it('guarantees input immutability', () => {
      const caseInput: CaseInput = Object.freeze({
        caseId: 'CASE-IMMUTABLE',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      });

      const events: Event[] = [
        Object.freeze({
          eventId: 'E1',
          caseId: 'CASE-IMMUTABLE',
          activity: 'Step1',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        }) as Event,
        Object.freeze({
          eventId: 'E2',
          caseId: 'CASE-IMMUTABLE',
          activity: 'Step1',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        }) as Event,
      ];

      Object.freeze(events);

      expect(() => reconstructLifecycle([caseInput], events)).not.toThrow();
    });

    it('reconstructs multiple isolated cases without cross-contamination', () => {
      const cases: CaseInput[] = [
        {
          caseId: 'CASE-A',
          openedAtMs: T0900,
          status: 'Completed',
          routeAuthorization: 'Approved',
          priority: 'Normal',
          complexity: 'Low',
          channel: 'Web',
          site: 'Site1',
        },
        {
          caseId: 'CASE-B',
          openedAtMs: T0910,
          status: 'In progress',
          routeAuthorization: 'Approved',
          priority: 'High',
          complexity: 'Medium',
          channel: 'Mobile',
          site: 'Site2',
        },
      ];

      const events: Event[] = [
        {
          eventId: 'EA1',
          caseId: 'CASE-A',
          activity: 'StepA',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'EB1',
          caseId: 'CASE-B',
          activity: 'StepB',
          lifecycle: 'Start',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
        {
          eventId: 'EA2',
          caseId: 'CASE-A',
          activity: 'StepA',
          lifecycle: 'Complete',
          tsMs: T0930,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 3,
        },
      ];

      const results = reconstructLifecycle(cases, events);
      expect(results).toHaveLength(2);

      const resA = results.find((r) => r.caseId === 'CASE-A')!;
      const resB = results.find((r) => r.caseId === 'CASE-B')!;

      expect(resA.path).toEqual(['StepA']);
      expect(resA.evidenceIds).toEqual(['EA1', 'EA2']);
      expect(resA.elapsedKind).toBe('final');

      expect(resB.path).toEqual(['StepB']);
      expect(resB.evidenceIds).toEqual(['EB1']);
      expect(resB.elapsedKind).toBe('unknown'); // StepB has no complete event, so no valid completion
    });

    it('directly exercises pairLifecycleEvents and calculateCaseTiming', () => {
      const events: Event[] = [
        {
          eventId: 'E1',
          caseId: 'CASE-DIRECT',
          activity: 'Step1',
          lifecycle: 'Start',
          tsMs: T0910,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 1,
        },
        {
          eventId: 'E2',
          caseId: 'CASE-DIRECT',
          activity: 'Step1',
          lifecycle: 'Complete',
          tsMs: T0920,
          actorId: null,
          department: 'D',
          system: 'S',
          stepInstance: '1',
          sourceRow: 2,
        },
      ];

      const activities = pairLifecycleEvents(events);
      expect(activities).toHaveLength(1);
      expect(activities[0].name).toBe('Step1');

      const caseInput: CaseInput = {
        caseId: 'CASE-DIRECT',
        openedAtMs: T0900,
        status: 'Completed',
        routeAuthorization: 'Approved',
        priority: 'Normal',
        complexity: 'Low',
        channel: 'Web',
        site: 'Site1',
      };

      const result = calculateCaseTiming(caseInput, activities, ['E1', 'E2']);
      expect(result.caseId).toBe('CASE-DIRECT');
      expect(result.path).toEqual(['Step1']);
      expect(result.elapsedMin).toBe(20);
    });
  });
});
