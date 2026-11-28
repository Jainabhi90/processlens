import { describe, it, expect } from 'vitest';
import type { CaseResult, CaseInput, Event } from '../../../src/contracts';
import {
  calculatePercentile,
  calculateDurationStats,
  calculateElapsedStats,
  calculateActivityPerformance,
  rankBottlenecks,
  calculateGroupedAnalytics,
  computeProcessAnalytics,
} from '../../../src/intelligence/analytics';

describe('Bottleneck & Performance Analytics (AR-02)', () => {
  describe('Percentile calculation convention', () => {
    it('implements nearest-rank percentile method with 1-based indexing', () => {
      const data = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
      // p50: ceil(0.50 * 10) = 5 -> index 4 -> 50
      expect(calculatePercentile(data, 50)).toBe(50);
      // p90: ceil(0.90 * 10) = 9 -> index 8 -> 90
      expect(calculatePercentile(data, 90)).toBe(90);
      // p0 and p100 bounds
      expect(calculatePercentile(data, 0)).toBe(10);
      expect(calculatePercentile(data, 100)).toBe(100);
    });

    it('returns null for empty array', () => {
      expect(calculatePercentile([], 50)).toBeNull();
      expect(calculatePercentile([], 90)).toBeNull();
    });
  });

  describe('Duration statistics and value handling', () => {
    it('preserves zero as a valid measured value', () => {
      const stats = calculateDurationStats([0, 0, 10]);
      expect(stats.count).toBe(3);
      expect(stats.excludedCount).toBe(0);
      expect(stats.mean).toBe(3.333);
      expect(stats.median).toBe(0);
      expect(stats.max).toBe(10);
      expect(stats.total).toBe(10);
    });

    it('excludes null, undefined, negative, and NaN/Infinity values', () => {
      const raw = [10, null, -5, undefined, 20, NaN, Infinity, -Infinity, 30];
      const stats = calculateDurationStats(raw);
      expect(stats.count).toBe(3); // 10, 20, 30
      expect(stats.excludedCount).toBe(6);
      expect(stats.mean).toBe(20);
      expect(stats.median).toBe(20);
      expect(stats.p90).toBe(30);
      expect(stats.max).toBe(30);
      expect(stats.total).toBe(60);
    });

    it('returns null for empty or completely invalid input groups', () => {
      const stats = calculateDurationStats([null, -10, NaN]);
      expect(stats.count).toBe(0);
      expect(stats.excludedCount).toBe(3);
      expect(stats.mean).toBeNull();
      expect(stats.median).toBeNull();
      expect(stats.p90).toBeNull();
      expect(stats.max).toBeNull();
      expect(stats.total).toBeNull();
    });

    it('reconciles accurately against manually calculated numbers', () => {
      // 5 values: 2, 4, 6, 8, 10
      // mean = 30 / 5 = 6
      // median = 6
      // p90: ceil(0.9 * 5) = 5 -> index 4 -> 10
      // max = 10
      // total = 30
      const stats = calculateDurationStats([2, 4, 6, 8, 10]);
      expect(stats.count).toBe(5);
      expect(stats.mean).toBe(6);
      expect(stats.median).toBe(6);
      expect(stats.p90).toBe(10);
      expect(stats.max).toBe(10);
      expect(stats.total).toBe(30);
    });
  });

  describe('Elapsed statistics', () => {
    it('distinguishes final elapsed metrics from observed elapsed metrics', () => {
      const cases: CaseResult[] = [
        {
          caseId: 'C1',
          path: ['A'],
          completedPath: ['A'],
          activities: [],
          status: 'Completed',
          elapsedMin: 120,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
        {
          caseId: 'C2',
          path: ['A'],
          completedPath: [],
          activities: [],
          status: 'In progress',
          elapsedMin: 45,
          elapsedKind: 'observed',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
        {
          caseId: 'C3',
          path: ['A'],
          completedPath: [],
          activities: [],
          status: 'Unknown',
          elapsedMin: null,
          elapsedKind: 'unknown',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'invalid',
        },
      ];

      const elapsed = calculateElapsedStats(cases);
      expect(elapsed.finalElapsed.count).toBe(1);
      expect(elapsed.finalElapsed.mean).toBe(120);

      expect(elapsed.observedElapsed.count).toBe(1);
      expect(elapsed.observedElapsed.mean).toBe(45);

      expect(elapsed.unknownElapsedCount).toBe(1);
    });
  });

  describe('Activity performance, rework, and bottleneck rankings', () => {
    it('calculates repeat and rework frequencies without confusing repeated lifecycle rows', () => {
      // In C1: Review occurs twice (2 separate step instances = 1 rework case)
      // In C2: Review occurs once
      const cases: CaseResult[] = [
        {
          caseId: 'C1',
          path: ['Review', 'Edit', 'Review'],
          completedPath: ['Review', 'Edit', 'Review'],
          activities: [
            {
              key: 'step-1',
              name: 'Review',
              startMs: 1000,
              endMs: 2000,
              waitMin: 10,
              processMin: 5,
              startEventId: 'e1',
              endEventId: 'e2',
              flags: [],
            },
            {
              key: 'step-2',
              name: 'Edit',
              startMs: 3000,
              endMs: 4000,
              waitMin: 2,
              processMin: 1,
              startEventId: 'e3',
              endEventId: 'e4',
              flags: [],
            },
            {
              key: 'step-3',
              name: 'Review', // second occurrence
              startMs: 5000,
              endMs: 6000,
              waitMin: 20,
              processMin: 5,
              startEventId: 'e5',
              endEventId: 'e6',
              flags: [],
            },
          ],
          status: 'Completed',
          elapsedMin: 35,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
        {
          caseId: 'C2',
          path: ['Review'],
          completedPath: ['Review'],
          activities: [
            {
              key: 'step-4',
              name: 'Review',
              startMs: 1000,
              endMs: 2000,
              waitMin: 15,
              processMin: 5,
              startEventId: 'e7',
              endEventId: 'e8',
              flags: [],
            },
          ],
          status: 'Completed',
          elapsedMin: 15,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
      ];

      const perf = calculateActivityPerformance(cases);
      const reviewPerf = perf['Review'];

      expect(reviewPerf).toBeDefined();
      expect(reviewPerf.caseCount).toBe(2);
      expect(reviewPerf.occurrenceCount).toBe(3);
      expect(reviewPerf.reworkCaseCount).toBe(1); // Only C1 experienced rework
      expect(reviewPerf.reworkFrequency).toBe(50); // 1 / 2 = 50%
      expect(reviewPerf.totalReworkOccurrences).toBe(1);

      // Wait stats for Review: [10, 20, 15] -> mean: 15, total: 45
      expect(reviewPerf.wait.count).toBe(3);
      expect(reviewPerf.wait.mean).toBe(15);
      expect(reviewPerf.wait.total).toBe(45);
    });

    it('ranks bottlenecks independently by average wait, cumulative wait, and p90 wait', () => {
      // Activity A: 1 sample with 100 min wait (high average, lower total)
      // Activity B: 10 samples with 20 min wait each (low average = 20, high total = 200)
      const cases: CaseResult[] = [
        {
          caseId: 'C1',
          path: ['A'],
          completedPath: ['A'],
          activities: [
            {
              key: 'k1',
              name: 'A',
              startMs: 0,
              endMs: 1,
              waitMin: 100,
              processMin: 1,
              startEventId: 'e1',
              endEventId: 'e2',
              flags: [],
            },
          ],
          status: 'Completed',
          elapsedMin: 101,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
      ];

      for (let i = 0; i < 10; i++) {
        cases.push({
          caseId: `CB-${i}`,
          path: ['B'],
          completedPath: ['B'],
          activities: [
            {
              key: `kb-${i}`,
              name: 'B',
              startMs: 0,
              endMs: 1,
              waitMin: 20,
              processMin: 1,
              startEventId: `eb1-${i}`,
              endEventId: `eb2-${i}`,
              flags: [],
            },
          ],
          status: 'Completed',
          elapsedMin: 21,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        });
      }

      const perf = calculateActivityPerformance(cases);
      const rankings = rankBottlenecks(perf);

      // By Average Wait: A (100) > B (20)
      expect(rankings.byAverageWait[0].activity).toBe('A');
      expect(rankings.byAverageWait[1].activity).toBe('B');

      // By Cumulative Wait: B (200) > A (100)
      expect(rankings.byCumulativeWait[0].activity).toBe('B');
      expect(rankings.byCumulativeWait[1].activity).toBe('A');

      // By P90 Wait: A (100) > B (20)
      expect(rankings.byP90Wait[0].activity).toBe('A');
    });

    it('handles tied bottlenecks deterministically using activity name', () => {
      const actStats = {
        Zebra: {
          activity: 'Zebra',
          wait: calculateDurationStats([50]),
          processing: calculateDurationStats([10]),
          caseCount: 1,
          occurrenceCount: 1,
          reworkCaseCount: 0,
          reworkFrequency: 0,
          totalReworkOccurrences: 0,
        },
        Alpha: {
          activity: 'Alpha',
          wait: calculateDurationStats([50]),
          processing: calculateDurationStats([10]),
          caseCount: 1,
          occurrenceCount: 1,
          reworkCaseCount: 0,
          reworkFrequency: 0,
          totalReworkOccurrences: 0,
        },
      };

      const rankings = rankBottlenecks(actStats);
      expect(rankings.byAverageWait[0].activity).toBe('Alpha');
      expect(rankings.byAverageWait[1].activity).toBe('Zebra');
    });
  });

  describe('Grouped analytics by cohort dimensions', () => {
    it('supports grouping by priority, complexity, site, channel, and department', () => {
      const cases: CaseResult[] = [
        {
          caseId: 'C1',
          path: ['Intake'],
          completedPath: ['Intake'],
          activities: [
            {
              key: 'k1',
              name: 'Intake',
              startMs: 0,
              endMs: 1,
              waitMin: 10,
              processMin: 5,
              startEventId: null,
              endEventId: null,
              flags: [],
            },
          ],
          status: 'Completed',
          elapsedMin: 15,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
        {
          caseId: 'C2',
          path: ['Intake'],
          completedPath: ['Intake'],
          activities: [
            {
              key: 'k2',
              name: 'Intake',
              startMs: 0,
              endMs: 1,
              waitMin: 50,
              processMin: 5,
              startEventId: null,
              endEventId: null,
              flags: [],
            },
          ],
          status: 'Completed',
          elapsedMin: 55,
          elapsedKind: 'final',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: [],
          dataQuality: 'complete',
        },
      ];

      const caseInputs: CaseInput[] = [
        {
          caseId: 'C1',
          openedAtMs: 0,
          status: 'Completed',
          routeAuthorization: 'Auth1',
          priority: 'High',
          complexity: 'Low',
          channel: 'Web',
          site: 'Headquarters',
        },
        {
          caseId: 'C2',
          openedAtMs: 0,
          status: 'Completed',
          routeAuthorization: 'Auth2',
          priority: 'Low',
          complexity: 'High',
          channel: 'Email',
          site: 'Remote',
        },
      ];

      const events: Event[] = [
        {
          eventId: 'E1',
          caseId: 'C1',
          activity: 'Intake',
          lifecycle: 'Start',
          tsMs: 0,
          actorId: null,
          department: 'Procurement',
          system: 'ERP',
          stepInstance: 'k1',
          sourceRow: 2,
        },
        {
          eventId: 'E2',
          caseId: 'C2',
          activity: 'Intake',
          lifecycle: 'Start',
          tsMs: 0,
          actorId: null,
          department: 'Finance',
          system: 'ERP',
          stepInstance: 'k2',
          sourceRow: 3,
        },
      ];

      const byPriority = calculateGroupedAnalytics(cases, caseInputs, events, 'priority');
      expect(byPriority).toHaveLength(2);
      expect(byPriority.map((g) => g.groupKey).sort()).toEqual(['High', 'Low']);

      const byDepartment = calculateGroupedAnalytics(cases, caseInputs, events, 'department');
      expect(byDepartment).toHaveLength(2);
      expect(byDepartment.map((g) => g.groupKey).sort()).toEqual(['Finance', 'Procurement']);
    });
  });

  describe('Full Process Analytics Integration', () => {
    it('computes full analytics without throwing and returns valid structure', () => {
      const summary = computeProcessAnalytics([], [], []);
      expect(summary.totalCases).toBe(0);
      expect(summary.rankings.byAverageWait).toEqual([]);
      expect(summary.groupings.byDepartment).toEqual([]);
    });
  });
});
