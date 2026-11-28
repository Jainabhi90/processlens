import type { CaseResult, CaseInput, Event, SOPStep } from '../../contracts';
import {
  investigateRootCauses,
  type RootCauseInvestigationSummary,
  type InvestigationOptions,
} from '../root-cause';

export interface DurationStats {
  count: number;
  excludedCount: number;
  mean: number | null;
  median: number | null;
  p90: number | null;
  max: number | null;
  total: number | null;
}

export interface ActivityPerformance {
  activity: string;
  wait: DurationStats;
  processing: DurationStats;
  caseCount: number;
  occurrenceCount: number;
  reworkCaseCount: number;
  reworkFrequency: number; // percentage of cases with > 1 occurrence of this activity
  totalReworkOccurrences: number; // additional executions beyond the first per case
}

export interface ElapsedStats {
  finalElapsed: DurationStats;
  observedElapsed: DurationStats;
  unknownElapsedCount: number;
}

export interface BottleneckRankings {
  byAverageWait: { activity: string; meanWait: number; sampleCount: number }[];
  byCumulativeWait: { activity: string; totalWait: number; sampleCount: number }[];
  byP90Wait: { activity: string; p90Wait: number; sampleCount: number }[];
}

export interface GroupedAnalytics {
  dimension: 'department' | 'priority' | 'complexity' | 'site' | 'channel';
  groupKey: string;
  caseCount: number;
  elapsed: ElapsedStats;
  topBottleneck: { activity: string; meanWait: number } | null;
}

export interface ProcessAnalyticsSummary {
  totalCases: number;
  elapsed: ElapsedStats;
  activities: Record<string, ActivityPerformance>;
  rankings: BottleneckRankings;
  rootCause?: RootCauseInvestigationSummary;
  groupings: {
    byDepartment: GroupedAnalytics[];
    byPriority: GroupedAnalytics[];
    byComplexity: GroupedAnalytics[];
    bySite: GroupedAnalytics[];
    byChannel: GroupedAnalytics[];
  };
}

/**
 * Calculates percentile using the standard Nearest-Rank method with 1-based indexing:
 * rank = Math.ceil((p / 100) * N) - 1 (in 0-indexed array)
 *
 * If values are empty, returns null.
 * Never returns NaN or Infinity.
 */
export function calculatePercentile(sortedValues: number[], p: number): number | null {
  if (sortedValues.length === 0) return null;
  if (p <= 0) return sortedValues[0];
  if (p >= 100) return sortedValues[sortedValues.length - 1];

  const rank = Math.ceil((p / 100) * sortedValues.length) - 1;
  const index = Math.max(0, Math.min(sortedValues.length - 1, rank));
  const val = sortedValues[index];
  return Number.isFinite(val) ? val : null;
}

/**
 * Calculates aggregate duration statistics on an array of raw duration values.
 *
 * Exclusions:
 * - null or undefined
 * - negative values (< 0)
 * - non-finite values (NaN, Infinity, -Infinity)
 *
 * Preservation:
 * - 0 is preserved as a valid measured duration.
 */
export function calculateDurationStats(rawValues: (number | null | undefined)[]): DurationStats {
  let excludedCount = 0;
  const validValues: number[] = [];

  for (const v of rawValues) {
    if (v === null || v === undefined) {
      excludedCount += 1;
      continue;
    }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      excludedCount += 1;
      continue;
    }
    validValues.push(v);
  }

  const count = validValues.length;
  if (count === 0) {
    return {
      count: 0,
      excludedCount,
      mean: null,
      median: null,
      p90: null,
      max: null,
      total: null,
    };
  }

  // Sort ascending for median and p90
  validValues.sort((a, b) => a - b);

  let sum = 0;
  let max = validValues[0];
  for (const v of validValues) {
    sum += v;
    if (v > max) max = v;
  }

  const mean = Math.round((sum / count) * 1000) / 1000;
  const total = Math.round(sum * 1000) / 1000;
  const median = calculatePercentile(validValues, 50);
  const p90 = calculatePercentile(validValues, 90);

  return {
    count,
    excludedCount,
    mean: Number.isFinite(mean) ? mean : null,
    median: median !== null ? Math.round(median * 1000) / 1000 : null,
    p90: p90 !== null ? Math.round(p90 * 1000) / 1000 : null,
    max: Number.isFinite(max) ? Math.round(max * 1000) / 1000 : null,
    total: Number.isFinite(total) ? total : null,
  };
}

/**
 * Calculates overall elapsed statistics separating final from observed durations.
 */
export function calculateElapsedStats(cases: CaseResult[]): ElapsedStats {
  const finalValues: (number | null)[] = [];
  const observedValues: (number | null)[] = [];
  let unknownElapsedCount = 0;

  for (const c of cases) {
    if (c.elapsedKind === 'final') {
      finalValues.push(c.elapsedMin);
    } else if (c.elapsedKind === 'observed') {
      observedValues.push(c.elapsedMin);
    } else {
      unknownElapsedCount += 1;
    }
  }

  return {
    finalElapsed: calculateDurationStats(finalValues),
    observedElapsed: calculateDurationStats(observedValues),
    unknownElapsedCount,
  };
}

/**
 * Computes performance analytics for each distinct activity across cases.
 * Accurately tracks rework (multiple distinct activity steps for the same activity in one case)
 * without confusing repeated raw lifecycle event rows.
 */
export function calculateActivityPerformance(cases: CaseResult[]): Record<string, ActivityPerformance> {
  const activityMap = new Map<
    string,
    {
      waitValues: (number | null)[];
      processValues: (number | null)[];
      casesVisiting: Set<string>;
      caseOccurrenceCounts: Map<string, number>;
    }
  >();

  for (const c of cases) {
    for (const act of c.activities) {
      let entry = activityMap.get(act.name);
      if (!entry) {
        entry = {
          waitValues: [],
          processValues: [],
          casesVisiting: new Set(),
          caseOccurrenceCounts: new Map(),
        };
        activityMap.set(act.name, entry);
      }
      entry.waitValues.push(act.waitMin);
      entry.processValues.push(act.processMin);
      entry.casesVisiting.add(c.caseId);

      const curCount = entry.caseOccurrenceCounts.get(c.caseId) ?? 0;
      entry.caseOccurrenceCounts.set(c.caseId, curCount + 1);
    }
  }

  const result: Record<string, ActivityPerformance> = {};

  for (const [name, entry] of activityMap.entries()) {
    const caseCount = entry.casesVisiting.size;
    let occurrenceCount = 0;
    let reworkCaseCount = 0;
    let totalReworkOccurrences = 0;

    for (const count of entry.caseOccurrenceCounts.values()) {
      occurrenceCount += count;
      if (count > 1) {
        reworkCaseCount += 1;
        totalReworkOccurrences += count - 1;
      }
    }

    const reworkFrequency =
      caseCount > 0 ? Math.round((reworkCaseCount / caseCount) * 10000) / 100 : 0;

    result[name] = {
      activity: name,
      wait: calculateDurationStats(entry.waitValues),
      processing: calculateDurationStats(entry.processValues),
      caseCount,
      occurrenceCount,
      reworkCaseCount,
      reworkFrequency,
      totalReworkOccurrences,
    };
  }

  return result;
}

/**
 * Ranks bottlenecks independently by:
 * 1. Average waiting time
 * 2. Cumulative waiting time
 * 3. P90 waiting time
 */
export function rankBottlenecks(
  activityStats: Record<string, ActivityPerformance>
): BottleneckRankings {
  const activities = Object.values(activityStats);

  // 1. By Average Wait
  const byAverageWait = activities
    .filter((a) => a.wait.mean !== null)
    .map((a) => ({
      activity: a.activity,
      meanWait: a.wait.mean as number,
      sampleCount: a.wait.count,
    }))
    .sort((a, b) => {
      if (b.meanWait !== a.meanWait) return b.meanWait - a.meanWait;
      return a.activity.localeCompare(b.activity);
    });

  // 2. By Cumulative Wait
  const byCumulativeWait = activities
    .filter((a) => a.wait.total !== null)
    .map((a) => ({
      activity: a.activity,
      totalWait: a.wait.total as number,
      sampleCount: a.wait.count,
    }))
    .sort((a, b) => {
      if (b.totalWait !== a.totalWait) return b.totalWait - a.totalWait;
      return a.activity.localeCompare(b.activity);
    });

  // 3. By P90 Wait
  const byP90Wait = activities
    .filter((a) => a.wait.p90 !== null)
    .map((a) => ({
      activity: a.activity,
      p90Wait: a.wait.p90 as number,
      sampleCount: a.wait.count,
    }))
    .sort((a, b) => {
      if (b.p90Wait !== a.p90Wait) return b.p90Wait - a.p90Wait;
      return a.activity.localeCompare(b.activity);
    });

  return {
    byAverageWait,
    byCumulativeWait,
    byP90Wait,
  };
}

/**
 * Computes grouped statistics for a given cohort dimension.
 * Associates case inputs and event department context.
 */
export function calculateGroupedAnalytics(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  events: Event[] = [],
  dimension: 'department' | 'priority' | 'complexity' | 'site' | 'channel'
): GroupedAnalytics[] {
  if (cases.length === 0) return [];

  const caseInputMap = new Map<string, CaseInput>();
  for (const ci of caseInputs) {
    caseInputMap.set(ci.caseId, ci);
  }

  // Precompute primary department per case from events if grouping by department
  const caseDepartmentMap = new Map<string, string>();
  if (dimension === 'department') {
    for (const ev of events) {
      if (!caseDepartmentMap.has(ev.caseId) && ev.department) {
        caseDepartmentMap.set(ev.caseId, ev.department);
      }
    }
  }

  const groups = new Map<string, CaseResult[]>();

  for (const c of cases) {
    let key = 'Unknown';
    if (dimension === 'department') {
      key = caseDepartmentMap.get(c.caseId) || 'Unknown';
    } else {
      const ci = caseInputMap.get(c.caseId);
      if (ci) {
        const val = ci[dimension];
        if (typeof val === 'string' && val.trim().length > 0) {
          key = val;
        }
      }
    }

    const list = groups.get(key) ?? [];
    list.push(c);
    groups.set(key, list);
  }

  const result: GroupedAnalytics[] = [];

  for (const [groupKey, groupCases] of groups.entries()) {
    const elapsed = calculateElapsedStats(groupCases);
    const actStats = calculateActivityPerformance(groupCases);
    const rankings = rankBottlenecks(actStats);
    const top = rankings.byAverageWait.length > 0 ? rankings.byAverageWait[0] : null;

    result.push({
      dimension,
      groupKey,
      caseCount: groupCases.length,
      elapsed,
      topBottleneck: top ? { activity: top.activity, meanWait: top.meanWait } : null,
    });
  }

  // Sort descending by case count, then groupKey
  result.sort((a, b) => {
    if (b.caseCount !== a.caseCount) return b.caseCount - a.caseCount;
    return a.groupKey.localeCompare(b.groupKey);
  });

  return result;
}

/**
 * Master process analytics entrypoint.
 */
export function computeProcessAnalytics(
  cases: CaseResult[],
  caseInputs: CaseInput[] = [],
  events: Event[] = [],
  sopSteps: SOPStep[] = [],
  options: InvestigationOptions = {}
): ProcessAnalyticsSummary {
  const elapsed = calculateElapsedStats(cases);
  const activities = calculateActivityPerformance(cases);
  const rankings = rankBottlenecks(activities);
  const rootCause = investigateRootCauses(cases, caseInputs, events, sopSteps, options);

  return {
    totalCases: cases.length,
    elapsed,
    activities,
    rankings,
    rootCause,
    groupings: {
      byDepartment: calculateGroupedAnalytics(cases, caseInputs, events, 'department'),
      byPriority: calculateGroupedAnalytics(cases, caseInputs, events, 'priority'),
      byComplexity: calculateGroupedAnalytics(cases, caseInputs, events, 'complexity'),
      bySite: calculateGroupedAnalytics(cases, caseInputs, events, 'site'),
      byChannel: calculateGroupedAnalytics(cases, caseInputs, events, 'channel'),
    },
  };
}
