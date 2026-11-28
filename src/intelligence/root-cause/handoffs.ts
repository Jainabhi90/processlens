import type { CaseResult, Event, SOPStep } from '../../contracts';
import type {
  HandoffTransition,
  HandoffAnalysisItem,
  DepartmentHandoffReport,
  RootCauseHypothesis,
} from './types';
import {
  cleanDurations,
  calculateMean,
  calculateMedian,
  compareCohortMetrics,
  twoProportionZTest,
} from './statistics';

/**
 * Builds a lookup of activity stepInstance -> department and caseId -> ordered activity departments.
 */
export function buildEventDepartmentMap(events: Event[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const ev of events) {
    const dept = (ev.department || '').trim();
    if (dept.length > 0) {
      if (ev.stepInstance) {
        map.set(`${ev.caseId}::${ev.stepInstance}`, dept);
      }
      map.set(`${ev.caseId}::${ev.activity}`, dept);
    }
  }
  return map;
}

/**
 * Extracts ordered department transitions and detects inter-department handoffs for a case.
 */
export function extractCaseHandoffs(
  caseResult: CaseResult,
  deptMap: Map<string, string>
): {
  handoffs: HandoffTransition[];
  caseDepartments: string[];
} {
  const handoffs: HandoffTransition[] = [];
  const caseDepartments: string[] = [];

  const activities = caseResult.activities;
  if (!activities || activities.length === 0) {
    return { handoffs, caseDepartments };
  }

  const resolvedDepts: string[] = [];

  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];
    const dept =
      deptMap.get(`${caseResult.caseId}::${act.key}`) ||
      deptMap.get(`${caseResult.caseId}::${act.name}`) ||
      'Unknown';

    resolvedDepts.push(dept);
    if (!caseDepartments.includes(dept) && dept !== 'Unknown') {
      caseDepartments.push(dept);
    }
  }

  for (let i = 0; i < activities.length - 1; i++) {
    const deptFrom = resolvedDepts[i];
    const deptTo = resolvedDepts[i + 1];
    const actFrom = activities[i];
    const actTo = activities[i + 1];

    if (deptFrom !== deptTo && deptFrom !== 'Unknown' && deptTo !== 'Unknown') {
      const evidenceIds: string[] = [];
      if (actFrom.startEventId) evidenceIds.push(actFrom.startEventId);
      if (actFrom.endEventId) evidenceIds.push(actFrom.endEventId);
      if (actTo.startEventId) evidenceIds.push(actTo.startEventId);
      if (actTo.endEventId) evidenceIds.push(actTo.endEventId);

      handoffs.push({
        fromDepartment: deptFrom,
        toDepartment: deptTo,
        activityFrom: actFrom.name,
        activityTo: actTo.name,
        waitMin: actTo.waitMin,
        caseId: caseResult.caseId,
        evidenceIds: Array.from(new Set(evidenceIds)).sort(),
      });
    }
  }

  return { handoffs, caseDepartments };
}

/**
 * Checks if a case contains rework (repeated activity names).
 */
export function hasCaseRework(caseResult: CaseResult): boolean {
  const counts = new Map<string, number>();
  for (const name of caseResult.path) {
    const c = (counts.get(name) ?? 0) + 1;
    if (c > 1) return true;
    counts.set(name, c);
  }
  return false;
}

/**
 * Checks if a case exhibits route deviations (unrecognized SOP steps or flags).
 */
export function hasCaseRouteDeviation(
  caseResult: CaseResult,
  sopSteps: SOPStep[] = []
): boolean {
  if (caseResult.flags && caseResult.flags.length > 0) {
    return true;
  }
  if (sopSteps.length === 0) return false;

  const validActivitiesForRoute = new Set<string>();
  for (const step of sopSteps) {
    if (step.route.toLowerCase() === caseResult.route.toLowerCase()) {
      validActivitiesForRoute.add(step.activity);
    }
  }

  if (validActivitiesForRoute.size === 0) return false;

  for (const act of caseResult.path) {
    if (!validActivitiesForRoute.has(act)) {
      return true;
    }
  }
  return false;
}

/**
 * Analyzes all department handoffs across cases and associations with:
 * - increased waiting time
 * - repeated activities
 * - rework
 * - route deviations
 */
export function analyzeDepartmentHandoffs(
  cases: CaseResult[],
  events: Event[] = [],
  sopSteps: SOPStep[] = [],
  minSampleSize: number = 5
): {
  report: DepartmentHandoffReport;
  hypotheses: RootCauseHypothesis[];
} {
  const deptMap = buildEventDepartmentMap(events);

  const casesWithHandoffs: CaseResult[] = [];
  const casesWithoutHandoffs: CaseResult[] = [];

  const handoffPairMap = new Map<
    string,
    {
      fromDept: string;
      toDept: string;
      transitions: HandoffTransition[];
      caseIds: Set<string>;
      evidenceIds: Set<string>;
    }
  >();

  const waitWithHandoffs: (number | null)[] = [];
  const waitWithoutHandoffs: (number | null)[] = [];

  let reworkCountWith = 0;
  let reworkCountWithout = 0;
  let deviationCountWith = 0;
  let deviationCountWithout = 0;

  let totalHandoffCount = 0;

  for (const c of cases) {
    const { handoffs } = extractCaseHandoffs(c, deptMap);
    const isRework = hasCaseRework(c);
    const isDeviation = hasCaseRouteDeviation(c, sopSteps);

    let caseWaitTotal = 0;
    let hasValidWait = false;
    for (const act of c.activities) {
      if (typeof act.waitMin === 'number' && act.waitMin >= 0) {
        caseWaitTotal += act.waitMin;
        hasValidWait = true;
      }
    }
    const waitVal = hasValidWait ? caseWaitTotal : null;

    if (handoffs.length > 0) {
      casesWithHandoffs.push(c);
      totalHandoffCount += handoffs.length;
      waitWithHandoffs.push(waitVal);
      if (isRework) reworkCountWith += 1;
      if (isDeviation) deviationCountWith += 1;

      for (const h of handoffs) {
        const pairKey = `${h.fromDepartment} -> ${h.toDepartment}`;
        let pairEntry = handoffPairMap.get(pairKey);
        if (!pairEntry) {
          pairEntry = {
            fromDept: h.fromDepartment,
            toDept: h.toDepartment,
            transitions: [],
            caseIds: new Set(),
            evidenceIds: new Set(),
          };
          handoffPairMap.set(pairKey, pairEntry);
        }
        pairEntry.transitions.push(h);
        pairEntry.caseIds.add(h.caseId);
        for (const evId of h.evidenceIds) {
          pairEntry.evidenceIds.add(evId);
        }
      }
    } else {
      casesWithoutHandoffs.push(c);
      waitWithoutHandoffs.push(waitVal);
      if (isRework) reworkCountWithout += 1;
      if (isDeviation) deviationCountWithout += 1;
    }
  }

  const handoffsByPair: HandoffAnalysisItem[] = [];
  for (const entry of handoffPairMap.values()) {
    const waits = cleanDurations(entry.transitions.map((t) => t.waitMin));
    handoffsByPair.push({
      fromDepartment: entry.fromDept,
      toDepartment: entry.toDept,
      transitionCount: entry.transitions.length,
      caseCount: entry.caseIds.size,
      caseIds: Array.from(entry.caseIds).sort(),
      averageWaitMin: calculateMean(waits),
      medianWaitMin: calculateMedian(waits),
      evidenceIds: Array.from(entry.evidenceIds).sort(),
    });
  }

  handoffsByPair.sort((a, b) => b.transitionCount - a.transitionCount);

  const cleanWaitWith = cleanDurations(waitWithHandoffs);
  const cleanWaitWithout = cleanDurations(waitWithoutHandoffs);

  const meanWaitWith = calculateMean(cleanWaitWith);
  const meanWaitWithout = calculateMean(cleanWaitWithout);

  const nWith = casesWithHandoffs.length;
  const nWithout = casesWithoutHandoffs.length;

  const reworkRateWith = nWith > 0 ? Math.round((reworkCountWith / nWith) * 1000) / 10 : 0;
  const reworkRateWithout = nWithout > 0 ? Math.round((reworkCountWithout / nWithout) * 1000) / 10 : 0;

  const deviationRateWith = nWith > 0 ? Math.round((deviationCountWith / nWith) * 1000) / 10 : 0;
  const deviationRateWithout = nWithout > 0 ? Math.round((deviationCountWithout / nWithout) * 1000) / 10 : 0;

  const report: DepartmentHandoffReport = {
    totalHandoffs: totalHandoffCount,
    casesWithHandoffsCount: nWith,
    casesWithoutHandoffsCount: nWithout,
    handoffsByPair,
    meanWaitWithHandoffs: meanWaitWith,
    meanWaitWithoutHandoffs: meanWaitWithout,
    reworkRateWithHandoffs: reworkRateWith,
    reworkRateWithoutHandoffs: reworkRateWithout,
    deviationRateWithHandoffs: deviationRateWith,
    deviationRateWithoutHandoffs: deviationRateWithout,
  };

  const hypotheses: RootCauseHypothesis[] = [];

  // Generate Hypothesis 1: Department handoffs and wait times
  if (nWith > 0) {
    const stats = compareCohortMetrics(
      'Handoff Cumulative Wait Time (min)',
      waitWithHandoffs,
      waitWithoutHandoffs,
      minSampleSize
    );

    const hasSufficientEvidence = stats.hasSufficientEvidence;
    const isDifferent =
      stats.differenceMean !== null && Math.abs(stats.differenceMean) > 0.001;

    let status: RootCauseHypothesis['status'] = 'no_significant_difference';
    if (!hasSufficientEvidence) {
      status = 'insufficient_sample';
    } else if (isDifferent && (stats.pValue === null || stats.pValue <= 0.1)) {
      status = 'sufficient_evidence';
    }

    const sourceCases = Array.from(
      new Set(casesWithHandoffs.map((c) => c.caseId))
    ).sort();
    const actNames = Array.from(
      new Set(
        casesWithHandoffs.flatMap((c) => c.activities.map((a) => a.name))
      )
    ).sort();
    const evIds = Array.from(
      new Set(casesWithHandoffs.flatMap((c) => c.evidenceIds))
    ).sort();

    const diffText =
      stats.differenceMean !== null && stats.differenceMean > 0
        ? `${stats.differenceMean} min higher`
        : stats.differenceMean !== null
          ? `${Math.abs(stats.differenceMean)} min lower`
          : 'not measurable';

    hypotheses.push({
      id: 'HYP-HANDOFF-WAIT-01',
      title: 'Department Handoffs and Cumulative Waiting Time',
      category: 'department_handoff',
      status,
      observedFinding: `Cases involving cross-department handoffs (N = ${nWith}) exhibited an observed average wait time of ${stats.delayedCohortMean ?? 'N/A'} min compared to ${stats.baselineCohortMean ?? 'N/A'} min for cases completed within a single department (N = ${nWithout}), representing an observed difference of ${diffText}.`,
      supportingStatistics: stats,
      hypothesis: status === 'sufficient_evidence'
        ? `Cross-department cases show an observed difference in queue time. Inspect the recorded transitions before attributing a cause.`
        : `There is insufficient evidence of a statistically supported queue-time difference between cases with and without department handoffs.`,
      limitation: `Observational timing correlation does not establish causality. Cohorts may differ systematically in initial scope or priority, and handoff delays may reflect scheduled batch reviews or organizational shift schedules rather than transfer inefficiency.`,
      recommendedHumanInvestigation: `Audit the top handoff transitions (${handoffsByPair.slice(0, 3).map((p) => `${p.fromDepartment}->${p.toDepartment}`).join(', ') || 'N/A'}) to examine whether cross-departmental queues result from asynchronous inbox polling or batch dispatch policies.`,
      sourceCaseIds: sourceCases,
      activityNames: actNames,
      evidenceIds: evIds,
    });
  }

  // Generate Hypothesis 2: Department handoffs and rework / repeated activities
  if (nWith > 0 && nWithout > 0) {
    const propTest = twoProportionZTest(
      reworkCountWith,
      nWith,
      reworkCountWithout,
      nWithout
    );
    const hasSufficient = nWith >= minSampleSize && nWithout >= minSampleSize;
    const diffPct = Math.round((reworkRateWith - reworkRateWithout) * 10) / 10;

    let status: RootCauseHypothesis['status'] = 'no_significant_difference';
    if (!hasSufficient) {
      status = 'insufficient_sample';
    } else if (diffPct > 0 && (propTest.pValue === null || propTest.pValue <= 0.1)) {
      status = 'sufficient_evidence';
    }

    const reworkCases = casesWithHandoffs
      .filter((c) => hasCaseRework(c))
      .map((c) => c.caseId)
      .sort();
    const sourceCases =
      reworkCases.length > 0
        ? reworkCases
        : casesWithHandoffs.map((c) => c.caseId).sort();

    hypotheses.push({
      id: 'HYP-HANDOFF-REWORK-02',
      title: 'Department Handoffs and Process Rework Frequency',
      category: 'rework_loop',
      status,
      observedFinding: `Cases undergoing inter-departmental handoffs demonstrated a ${reworkRateWith}% rework rate (${reworkCountWith}/${nWith} cases) versus ${reworkRateWithout}% (${reworkCountWithout}/${nWithout} cases) for single-department cases.`,
      supportingStatistics: {
        metricName: 'Rework Rate (%)',
        delayedCohortMean: reworkRateWith,
        baselineCohortMean: reworkRateWithout,
        delayedCohortMedian: null,
        baselineCohortMedian: null,
        differenceMean: diffPct,
        ratioMean: reworkRateWithout > 0 ? Math.round((reworkRateWith / reworkRateWithout) * 100) / 100 : null,
        delayedSampleSize: nWith,
        baselineSampleSize: nWithout,
        minSampleSizeRequired: minSampleSize,
        hasSufficientEvidence: hasSufficient,
        pValue: propTest.pValue,
        effectSize: propTest.z,
        metadata: {
          reworkCountWith,
          reworkCountWithout,
        },
      },
      hypothesis: `Information or document re-submissions appear more frequently in multi-department cases. Observational data indicates an association between handoffs and repeated step occurrences.`,
      limitation: `Correlation does not prove that department transitions cause rework. Complex or defective cases may naturally necessitate input from multiple specialized departments.`,
      recommendedHumanInvestigation: `Review handoff intake criteria to verify whether incomplete documentation transferred between departments triggers secondary revision requests.`,
      sourceCaseIds: sourceCases,
      activityNames: Array.from(
        new Set(
          casesWithHandoffs
            .filter((c) => hasCaseRework(c))
            .flatMap((c) => c.path)
        )
      ).sort(),
      evidenceIds: Array.from(
        new Set(
          casesWithHandoffs
            .filter((c) => hasCaseRework(c))
            .flatMap((c) => c.evidenceIds)
        )
      ).sort(),
    });
  }

  // Generate Hypothesis 3: Department handoffs and route deviations
  if (nWith > 0 && nWithout > 0 && sopSteps.length > 0) {
    const propTest = twoProportionZTest(
      deviationCountWith,
      nWith,
      deviationCountWithout,
      nWithout
    );
    const hasSufficient = nWith >= minSampleSize && nWithout >= minSampleSize;
    const diffPct = Math.round((deviationRateWith - deviationRateWithout) * 10) / 10;

    let status: RootCauseHypothesis['status'] = 'no_significant_difference';
    if (!hasSufficient) {
      status = 'insufficient_sample';
    } else if (diffPct > 0 && (propTest.pValue === null || propTest.pValue <= 0.1)) {
      status = 'sufficient_evidence';
    }

    const deviationCases = casesWithHandoffs
      .filter((c) => hasCaseRouteDeviation(c, sopSteps))
      .map((c) => c.caseId)
      .sort();
    const sourceCases =
      deviationCases.length > 0
        ? deviationCases
        : casesWithHandoffs.map((c) => c.caseId).sort();

    hypotheses.push({
      id: 'HYP-HANDOFF-DEVIATION-03',
      title: 'Department Handoffs and Route Deviations',
      category: 'route_deviation',
      status,
      observedFinding: `Route deviations were recorded in ${deviationRateWith}% of multi-department cases (${deviationCountWith}/${nWith}) compared to ${deviationRateWithout}% of single-department cases (${deviationCountWithout}/${nWithout}).`,
      supportingStatistics: {
        metricName: 'Route Deviation Rate (%)',
        delayedCohortMean: deviationRateWith,
        baselineCohortMean: deviationRateWithout,
        delayedCohortMedian: null,
        baselineCohortMedian: null,
        differenceMean: diffPct,
        ratioMean: deviationRateWithout > 0 ? Math.round((deviationRateWith / deviationRateWithout) * 100) / 100 : null,
        delayedSampleSize: nWith,
        baselineSampleSize: nWithout,
        minSampleSizeRequired: minSampleSize,
        hasSufficientEvidence: hasSufficient,
        pValue: propTest.pValue,
        effectSize: propTest.z,
      },
      hypothesis: `Cases spanning multiple departments are more frequently routed through non-standard transition pathways. Cross-team handoffs correlate with variations from standard operating procedures.`,
      limitation: `Observational association does not prove causation; exceptional cases with unique regulatory requirements may mandate both multi-department review and non-standard execution paths.`,
      recommendedHumanInvestigation: `Examine SOP transition paths between the involved departments to determine whether current procedures accommodate edge cases or if ad-hoc bypasses are occurring.`,
      sourceCaseIds: sourceCases,
      activityNames: Array.from(
        new Set(
          casesWithHandoffs
            .filter((c) => hasCaseRouteDeviation(c, sopSteps))
            .flatMap((c) => c.path)
        )
      ).sort(),
      evidenceIds: Array.from(
        new Set(
          casesWithHandoffs
            .filter((c) => hasCaseRouteDeviation(c, sopSteps))
            .flatMap((c) => c.evidenceIds)
        )
      ).sort(),
    });
  }

  return {
    report,
    hypotheses,
  };
}
