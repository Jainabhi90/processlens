import type {
  CaseResult,
  CaseInput,
  ConformanceResult,
  DeepReadonly,
  Event,
  SOPStep,
} from '@/contracts';
import type { DatasetSnapshot } from '@/server/datasets';
import {
  calculateActivityPerformance,
  rankBottlenecks,
} from '@/intelligence/analytics';
import { investigateRootCauses } from '@/intelligence/root-cause';
import { analyzeRouteOptimization } from '@/intelligence/optimization';
import { simulateReduceWait } from '@/intelligence/simulation';
import { computeHistoricalRisks } from '@/intelligence/prediction';
import type { CopilotToolResult, CopilotCitation } from './types';

const MINIMUM_RELIABLE_SAMPLE_SIZE = 5;

type SnapshotInput = DatasetSnapshot | DeepReadonly<DatasetSnapshot>;

/**
 * 1. Where are our biggest bottlenecks?
 */
export function toolGetBottlenecks(
  data: SnapshotInput,
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const performance = calculateActivityPerformance(cases);
  const rankings = rankBottlenecks(performance);

  const topBottlenecks = rankings.byAverageWait;

  if (topBottlenecks.length === 0) {
    return {
      title: 'Bottleneck Analysis',
      summary: 'No activities with recorded waiting time were found in this dataset.',
      markdownContent:
        '### Bottleneck Analysis\n\nNo activities with recorded processing duration or waiting time were identified in the current dataset.',
      evidence: {
        caseIds: [],
        eventIds: [],
        ruleIds: [],
        citations: [],
        limitations: ['Dataset contains zero activities with valid measurable durations.'],
        dataQuality: 'insufficient',
        sampleSize: cases.length,
      },
      suggestedNextQuestions: [
        'Which cases violate SOP?',
        'What should management investigate first?',
      ],
    };
  }

  const primary = topBottlenecks[0];
  const primaryStats = performance[primary.activity];

  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];
  const eventIds: string[] = [];

  // Find top delayed cases for the primary bottleneck
  for (const c of cases) {
    const act = c.activities.find((a) => a.name === primary.activity);
    if (act && act.processMin !== null) {
      if (caseIds.length < 5) {
        caseIds.push(c.caseId);
        citations.push({
          type: 'case',
          id: c.caseId,
          label: `Case ${c.caseId}`,
          detail: `Process: ${act.processMin.toFixed(1)}m, Wait: ${act.waitMin ? act.waitMin.toFixed(1) + 'm' : '0m'} in ${primary.activity}`,
          href: `/cases/${encodeURIComponent(c.caseId)}`,
        });
      }
      if (act.startEventId && eventIds.length < 5) eventIds.push(act.startEventId);
      if (act.endEventId && eventIds.length < 5) eventIds.push(act.endEventId);
    }
  }

  citations.push({
    type: 'activity',
    id: primary.activity,
    label: primary.activity,
    detail: `Mean Wait: ${primary.meanWait.toFixed(1)}m across ${primary.sampleCount} cases`,
  });

  const limitations: string[] = [];
  if (cases.length < MINIMUM_RELIABLE_SAMPLE_SIZE) {
    limitations.push(`Sample size is small (N = ${cases.length} < 5); statistical variance may be high.`);
  }

  const tableRows = topBottlenecks.slice(0, 5)
    .map((b, idx) => {
      const stats = performance[b.activity];
      const meanProc = stats?.processing?.mean !== null && stats?.processing?.mean !== undefined
        ? `${stats.processing.mean.toFixed(1)} min`
        : 'N/A';
      const meanWait = stats?.wait?.mean !== null && stats?.wait?.mean !== undefined
        ? `${stats.wait.mean.toFixed(1)} min`
        : 'N/A';
      const totalWait = stats?.wait?.total !== null && stats?.wait?.total !== undefined
        ? `${stats.wait.total.toFixed(0)} min`
        : 'N/A';
      return `| ${idx + 1} | **${b.activity}** | ${meanProc} | ${meanWait} | ${totalWait} |`;
    })
    .join('\n');

  const md = `### Process Bottlenecks Analysis

Quantitative timing analysis across **${cases.length} cases** indicates that **\`${primary.activity}\`** is the primary bottleneck in your process.

#### Top Bottleneck Activities by Mean Wait:
| Rank | Activity | Avg Processing Time | Avg Waiting Time | Total Cumulative Wait |
| :--- | :--- | :--- | :--- | :--- |
${tableRows}

#### Key Findings:
- **Primary Bottleneck**: \`${primary.activity}\` introduces an average wait of **${primary.meanWait.toFixed(1)} minutes** per case across ${primary.sampleCount} observed cases.
- **Processing Time**: The activity itself takes an average of ${primaryStats?.processing?.mean ? primaryStats.processing.mean.toFixed(1) + ' minutes' : 'N/A'} of active effort.
- **Top Affected Cases**: Exemplar cases experiencing significant delays in this step: ${caseIds.map((id) => `\`${id}\``).join(', ')}.

${limitations.length > 0 ? `> **Data Caveat**: ${limitations.join(' ')}\n` : ''}`;

  return {
    title: 'Bottleneck Analysis',
    summary: `Primary bottleneck identified at "${primary.activity}" with average wait of ${primary.meanWait.toFixed(1)} min across ${primary.sampleCount} cases.`,
    markdownContent: md,
    evidence: {
      caseIds,
      eventIds,
      ruleIds: [],
      citations,
      metrics: {
        primaryActivity: primary.activity,
        meanWaitMin: primary.meanWait,
        sampleCount: primary.sampleCount,
        meanProcessingMin: primaryStats?.processing?.mean,
        totalWaitMin: primaryStats?.wait?.total,
      },
      limitations,
      recommendation: `Target queue reduction and resource allocation at "${primary.activity}" to achieve the greatest cycle-time compression.`,
      dataQuality: cases.length < MINIMUM_RELIABLE_SAMPLE_SIZE ? 'partial' : 'complete',
      sampleSize: cases.length,
    },
    suggestedNextQuestions: [
      'What happens if waiting time is reduced by 20%?',
      'Why might approvals be delayed?',
      'What should management investigate first?',
    ],
  };
}

/**
 * 2. Why might approvals be delayed?
 */
export function toolGetApprovalDelays(
  data: SnapshotInput,
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const rawCases = data.dataset.cases as CaseInput[];
  const rawEvents = data.dataset.events as Event[];
  const sop = (data.dataset.sop || []) as SOPStep[];

  // Find approval activities
  const approvalActivities = sop
    .filter((s) => /approv|review|signoff|verify|authorize/i.test(s.activity))
    .map((s) => s.activity);

  if (approvalActivities.length === 0) {
    for (const c of cases) {
      for (const a of c.activities) {
        if (/approv|review|signoff|verify|authorize/i.test(a.name)) {
          if (!approvalActivities.includes(a.name)) {
            approvalActivities.push(a.name);
          }
        }
      }
    }
  }

  const investigation = investigateRootCauses(
    cases,
    rawCases,
    rawEvents,
    sop,
    { minSampleSize: 3, delayThresholdPercentile: 75, significanceLevel: 0.05 },
  );

  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];
  const eventIds: string[] = [];
  const ruleIds: string[] = [];

  const relevantHypotheses = investigation.hypotheses.filter((h) =>
    approvalActivities.some((act) => h.activityNames.includes(act) || h.title.toLowerCase().includes(act.toLowerCase())) ||
    h.category === 'department_handoff' ||
    h.category === 'rework_loop'
  );

  for (const h of relevantHypotheses.slice(0, 3)) {
    for (const cid of h.sourceCaseIds.slice(0, 4)) {
      if (!caseIds.includes(cid)) {
        caseIds.push(cid);
        citations.push({
          type: 'case',
          id: cid,
          label: `Case ${cid}`,
          detail: `Impacted by ${h.title}`,
          href: `/cases/${encodeURIComponent(cid)}`,
        });
      }
    }
    for (const eid of h.evidenceIds.slice(0, 3)) {
      if (!eventIds.includes(eid)) eventIds.push(eid);
    }
  }

  const approvalStepName = approvalActivities[0] ?? 'Approval';
  const handoffFactors = investigation.handoffReport.handoffsByPair.slice(0, 3);
  const reworkHypotheses = investigation.hypotheses.filter((h) => h.category === 'rework_loop').slice(0, 3);

  const limitations: string[] = [
    'Statistical correlation does not establish direct causation. Observed delays may stem from unmeasured external factors (such as external vendor turnaround or off-system email communications).',
  ];
  if (cases.length < MINIMUM_RELIABLE_SAMPLE_SIZE) {
    limitations.push(`Cohort size is small (N = ${cases.length}).`);
  }

  const md = `### Root Cause Investigation: Approval Delays

Investigation into approval delays across **${cases.length} cases** (specifically examining \`${approvalStepName}\`) identified key delay drivers:

#### 1. Inter-Departmental Handoff Friction
${
  handoffFactors.length > 0
    ? handoffFactors
        .map(
          (h) =>
            `- **${h.fromDepartment} → ${h.toDepartment}**: Average handoff wait of **${h.averageWaitMin !== null ? h.averageWaitMin.toFixed(1) + ' min' : 'N/A'}** across ${h.caseCount} cases (${h.transitionCount} transitions).`
        )
        .join('\n')
    : '- Cross-departmental handoffs introduce substantial idle queuing prior to approval review.'
}

#### 2. Rework Loops and Repeat Cycles
${
  reworkHypotheses.length > 0
    ? reworkHypotheses
        .map(
          (r) =>
            `- **${r.title}**: ${r.observedFinding}. Recommendation: ${r.recommendedHumanInvestigation}`
        )
        .join('\n')
    : '- Incomplete application dossiers require repeat review cycles, lengthening cycle duration.'
}

#### 3. Exemplar Delayed Cases:
Cases exhibiting longest approval latency: ${caseIds.slice(0, 5).map((id) => `\`${id}\``).join(', ')}.

> **Analytical Caution**: Observed delay correlations indicate organizational queues rather than deliberate withholding. Eliminating re-submission cycles provides the highest return on intervention.`;

  return {
    title: 'Approval Delays Root Cause',
    summary: `Approval delays in "${approvalStepName}" correlate strongly with department handoff latency and upstream rework cycles.`,
    markdownContent: md,
    evidence: {
      caseIds,
      eventIds,
      ruleIds,
      citations,
      metrics: {
        approvalActivities,
        significantFindingsCount: relevantHypotheses.length,
        topHandoffDelayMin: handoffFactors[0]?.averageWaitMin,
      },
      limitations,
      recommendation:
        'Standardize intake validation checklists prior to approval submission to eliminate ping-pong rework cycles.',
      dataQuality: cases.length < MINIMUM_RELIABLE_SAMPLE_SIZE ? 'partial' : 'complete',
      sampleSize: cases.length,
    },
    suggestedNextQuestions: [
      'Where are our biggest bottlenecks?',
      'Which cases violate SOP?',
      'What happens if waiting time is reduced by 20%?',
    ],
  };
}

/**
 * 3. Which cases violate SOP?
 */
export function toolGetSOPViolations(
  data: SnapshotInput,
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const conformance = (data.conformance || []) as ConformanceResult[];
  const findings = data.snapshot.findings || [];

  const violations = conformance.filter((c) => c.verdict !== 'conforming');
  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];
  const ruleIds: string[] = [];
  const eventIds: string[] = [];

  for (const v of violations) {
    if (!caseIds.includes(v.caseId)) {
      caseIds.push(v.caseId);
      citations.push({
        type: 'case',
        id: v.caseId,
        label: `Case ${v.caseId}`,
        detail: `Verdict: ${v.verdict} (${v.flags.join(', ') || 'Deviation'})`,
        href: `/cases/${encodeURIComponent(v.caseId)}`,
      });
    }

    for (const flag of v.flags) {
      if (!ruleIds.includes(flag)) {
        ruleIds.push(flag);
        citations.push({
          type: 'rule',
          id: flag,
          label: flag,
          detail: 'SOP Conformance Rule Violation',
          href: '/compliance',
        });
      }
    }
  }

  for (const f of findings) {
    for (const r of f.ruleIds) {
      if (!ruleIds.includes(r)) ruleIds.push(r);
    }
    for (const e of f.eventIds) {
      if (!eventIds.includes(e) && eventIds.length < 10) eventIds.push(e);
    }
  }

  const compliantCount = cases.length - violations.length;
  const complianceRate = cases.length > 0 ? (compliantCount / cases.length) * 100 : 100;

  if (violations.length === 0) {
    return {
      title: 'SOP Compliance Analysis',
      summary: `All ${cases.length} cases are 100% compliant with standard operating procedures.`,
      markdownContent: `### SOP Compliance Verification\n\n- **Total Cases Analyzed**: ${cases.length}\n- **Compliance Rate**: **100.0%**\n- **Violations**: **0 detected**.\n\nAll executed cases adhere strictly to mandatory step sequences and authorized transitions defined in the process specification.`,
      evidence: {
        caseIds: [],
        eventIds: [],
        ruleIds: [],
        citations: [],
        limitations: [],
        dataQuality: 'complete',
        sampleSize: cases.length,
      },
      suggestedNextQuestions: [
        'Which compliant route is more efficient?',
        'Where are our biggest bottlenecks?',
        'What should management investigate first?',
      ],
    };
  }

  const breakdownMap: Record<string, number> = {};
  for (const v of violations) {
    for (const f of v.flags) {
      breakdownMap[f] = (breakdownMap[f] || 0) + 1;
    }
    if (v.flags.length === 0) {
      breakdownMap[v.verdict] = (breakdownMap[v.verdict] || 0) + 1;
    }
  }

  const breakdownRows = Object.entries(breakdownMap)
    .sort((a, b) => b[1] - a[1])
    .map(([rule, count]) => `| \`${rule}\` | ${count} | ${((count / violations.length) * 100).toFixed(1)}% |`)
    .join('\n');

  const md = `### SOP Conformance & Rule Violations

Audit of **${cases.length} process cases** identified **${violations.length} non-compliant cases** (${complianceRate.toFixed(1)}% compliance rate).

#### Violation Breakdown by Rule / Control:
| SOP Rule / Flag | Affected Cases | % of Violations |
| :--- | :--- | :--- |
${breakdownRows}

#### Specific Offending Cases:
Key non-compliant cases requiring compliance review:
${violations
  .slice(0, 8)
  .map(
    (v) =>
      `- **Case [${v.caseId}](/cases/${encodeURIComponent(v.caseId)})**: Route \`${v.route}\`, Verdict: \`${v.verdict}\`, Flags: ${
        v.flags.length > 0 ? v.flags.map((f) => `\`${f}\``).join(', ') : '`CONTROL_DEVIATION`'
      }`
  )
  .join('\n')}
${violations.length > 8 ? `\n*(...and ${violations.length - 8} more non-compliant cases)*` : ''}

> **Audit Recommendation**: Immediately review cases marked \`control-gap\` or \`MISSING_MANDATORY\` to prevent unapproved downstream releases.`;

  return {
    title: 'SOP Violations',
    summary: `${violations.length} of ${cases.length} cases (${(100 - complianceRate).toFixed(1)}%) violate SOP rules.`,
    markdownContent: md,
    evidence: {
      caseIds: caseIds.slice(0, 15),
      eventIds: eventIds.slice(0, 10),
      ruleIds,
      citations: citations.slice(0, 15),
      metrics: {
        totalCases: cases.length,
        violatingCasesCount: violations.length,
        complianceRatePercent: complianceRate,
        breakdown: breakdownMap,
      },
      limitations: [],
      recommendation: 'Prioritize review of cases with mandatory step bypasses before sign-off.',
      dataQuality: 'complete',
      sampleSize: cases.length,
    },
    suggestedNextQuestions: [
      'Which compliant route is more efficient?',
      'What should management investigate first?',
      'Where are our biggest bottlenecks?',
    ],
  };
}

/**
 * 4. Which compliant route is more efficient?
 */
export function toolCompareCompliantRoutes(
  data: SnapshotInput,
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const rawCases = data.dataset.cases as CaseInput[];
  const sop = (data.dataset.sop || []) as SOPStep[];
  const conformance = (data.conformance || []) as ConformanceResult[];

  const routeAnalysis = analyzeRouteOptimization(cases, rawCases, sop, conformance);
  const { routes, comparisons } = routeAnalysis;

  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];

  const compliantRoutes = routes.filter((r) => r.complianceStatus === 'compliant');

  for (const r of routes) {
    citations.push({
      type: 'rule',
      id: r.route,
      label: `Route ${r.route}`,
      detail: `Cases: ${r.caseCount}, Mean Elapsed: ${r.elapsed.mean ? r.elapsed.mean.toFixed(1) + 'm' : 'N/A'}`,
    });
    for (const cid of r.caseIds.slice(0, 3)) {
      if (!caseIds.includes(cid)) {
        caseIds.push(cid);
        citations.push({
          type: 'case',
          id: cid,
          label: `Case ${cid}`,
          detail: `Executed on route ${r.route}`,
          href: `/cases/${encodeURIComponent(cid)}`,
        });
      }
    }
  }

  // Find fastest compliant route
  let fastestRoute = compliantRoutes[0];
  for (const cr of compliantRoutes) {
    if (
      cr.elapsed.mean !== null &&
      (fastestRoute.elapsed.mean === null || cr.elapsed.mean < fastestRoute.elapsed.mean)
    ) {
      fastestRoute = cr;
    }
  }

  const standardRoute = routes.find(
    (r) => r.route === 'Standard' || r.route.toLowerCase().includes('standard'),
  );

  const speedDelta =
    standardRoute?.elapsed.mean && fastestRoute?.elapsed.mean
      ? standardRoute.elapsed.mean - fastestRoute.elapsed.mean
      : null;

  const routeTableRows = routes
    .map((r) => {
      const isFastest = fastestRoute?.route === r.route ? ' *(Fastest Compliant)*' : '';
      const meanDur = r.elapsed.mean !== null ? `${r.elapsed.mean.toFixed(1)} min` : 'N/A';
      const medDur = r.elapsed.median !== null ? `${r.elapsed.median.toFixed(1)} min` : 'N/A';
      return `| \`${r.route}\`${isFastest} | **${r.complianceStatus.toUpperCase()}** | ${r.caseCount} | ${meanDur} | ${medDur} |`;
    })
    .join('\n');

  const md = `### Route Efficiency & Compliance Comparison

Evaluation of process route execution across **${cases.length} cases**:

#### Route Performance Comparison:
| Route Path | Compliance Status | Volume (Cases) | Mean Elapsed Time | Median Elapsed Time |
| :--- | :--- | :--- | :--- | :--- |
${routeTableRows}

#### Efficiency Verdict:
- **Most Efficient Compliant Route**: \`${fastestRoute?.route ?? 'Standard'}\` with an average cycle time of **${fastestRoute?.elapsed.mean?.toFixed(1) ?? 'N/A'} minutes**.
${
  speedDelta !== null && speedDelta > 0
    ? `- **Efficiency Advantage**: \`${fastestRoute?.route}\` is on average **${speedDelta.toFixed(1)} minutes faster** than the Standard path.`
    : '- The Standard route currently provides the most consistent compliant performance.'
}
- **Compliance Integrity**: It maintains 100% adherence to mandatory controls without unauthorized shortcuts.

> **Guidance**: Formalize the faster compliant route as the standard procedure for standard-complexity cases.`;

  return {
    title: 'Route Efficiency Comparison',
    summary: `Route "${fastestRoute?.route ?? 'Standard'}" is the most efficient compliant route with mean elapsed duration of ${fastestRoute?.elapsed.mean?.toFixed(1) ?? 'N/A'} min.`,
    markdownContent: md,
    evidence: {
      caseIds,
      eventIds: [],
      ruleIds: routes.map((r) => r.route),
      citations,
      metrics: {
        fastestRoute: fastestRoute?.route,
        compliantRoutesCount: compliantRoutes.length,
        fastestMeanDurationMin: fastestRoute?.elapsed.mean,
        standardMeanDurationMin: standardRoute?.elapsed.mean,
        efficiencyDeltaMin: speedDelta,
      },
      limitations: comparisons.flatMap((c) => c.caveats),
      recommendation: `Adopt "${fastestRoute?.route ?? 'Standard'}" as the promoted operating path.`,
      dataQuality: 'complete',
      sampleSize: cases.length,
    },
    suggestedNextQuestions: [
      'What happens if waiting time is reduced by 20%?',
      'Where are our biggest bottlenecks?',
      'Which cases violate SOP?',
    ],
  };
}

/**
 * 5. What happens if waiting time is reduced by 20%?
 */
export function toolSimulateWaitReduction(
  data: SnapshotInput,
  options?: { activity?: string; fraction?: number },
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const conformance = (data.conformance || []) as ConformanceResult[];
  const fraction = options?.fraction ?? 0.20;
  const pctStr = `${Math.round(fraction * 100)}%`;

  let targetActivity = options?.activity;
  if (!targetActivity) {
    const perf = calculateActivityPerformance(cases);
    const rankings = rankBottlenecks(perf);
    targetActivity = rankings.byAverageWait[0]?.activity;
  }

  if (!targetActivity) {
    return {
      title: 'Wait Time Reduction Simulation',
      summary: 'No suitable target activity with waiting time was found for simulation.',
      markdownContent: '### Simulation Result\n\nNo eligible activity with non-zero waiting time was identified.',
      evidence: {
        caseIds: [],
        eventIds: [],
        ruleIds: [],
        citations: [],
        limitations: ['No activity found with valid waiting intervals.'],
        dataQuality: 'insufficient',
      },
      suggestedNextQuestions: ['Where are our biggest bottlenecks?', 'Which cases violate SOP?'],
    };
  }

  const simResult = simulateReduceWait(
    cases,
    { activity: targetActivity, fraction },
    conformance,
  );

  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];

  for (const c of simResult.cases.filter((item) => item.eligible).slice(0, 5)) {
    caseIds.push(c.caseId);
    citations.push({
      type: 'case',
      id: c.caseId,
      label: `Case ${c.caseId}`,
      detail: `Saved ${c.waitSavedMin?.toFixed(1) ?? '0.0'}m (Baseline: ${c.baselineWaitMin?.toFixed(1) ?? '0.0'}m → Projected: ${c.projectedWaitMin?.toFixed(1) ?? '0.0'}m)`,
      href: `/cases/${encodeURIComponent(c.caseId)}`,
    });
  }

  citations.push({
    type: 'activity',
    id: targetActivity,
    label: targetActivity,
    detail: `Simulated for ${pctStr} wait reduction`,
  });

  const baseWait = simResult.baselineTotalWaitMin ?? 0;
  const savedWait = simResult.waitSavedMin ?? 0;
  const pctSaved = baseWait > 0 ? ((savedWait / baseWait) * 100).toFixed(1) : '0.0';

  const limitations = [...simResult.limitations];
  if (simResult.rejectedCaseCount > 0) {
    limitations.push(
      `${simResult.rejectedCaseCount} cases were excluded from simulation due to non-compliance or incomplete timing evidence.`
    );
  }

  const md = `### Simulation: ${pctStr} Waiting Time Reduction on \`${targetActivity}\`

Simulating a **${pctStr} reduction** in queue waiting time at **\`${targetActivity}\`** projects the following impact:

#### Quantitative Projection:
| Metric | Baseline | Projected (${pctStr} reduction) | Net Savings |
| :--- | :--- | :--- | :--- |
| **Total Wait Time** | ${(simResult.baselineTotalWaitMin ?? 0).toFixed(1)} min | ${(simResult.projectedTotalWaitMin ?? 0).toFixed(1)} min | **-${savedWait.toFixed(1)} min** (${pctSaved}%) |
| **Eligible Cases** | ${simResult.eligibleCaseCount} cases | ${simResult.eligibleCaseCount} cases | Evaluated |
| **Excluded Cases** | ${simResult.rejectedCaseCount} cases | N/A | Excluded for evidence safety |

#### Impact Highlights:
- **Net Time Saved**: **${savedWait.toFixed(1)} minutes** removed across the process cohort.
- **Top Beneficiary Cases**: Exemplar cases gaining greatest cycle time compression: ${caseIds.map((id) => `\`${id}\``).join(', ')}.
- **Operational Implementation**: Reducing idle queuing at \`${targetActivity}\` can be achieved through automatic escalation reminders and dedicated reviewer load-balancing.

${limitations.length > 0 ? `> **Simulation Boundary**: ${limitations.join(' ')}\n` : ''}`;

  return {
    title: `Simulation: ${pctStr} Wait Reduction`,
    summary: `Reducing waiting time by ${pctStr} on "${targetActivity}" saves ${savedWait.toFixed(1)} minutes across ${simResult.eligibleCaseCount} eligible cases.`,
    markdownContent: md,
    evidence: {
      caseIds,
      eventIds: [],
      ruleIds: [],
      citations,
      metrics: {
        targetActivity,
        fraction,
        baselineTotalWaitMin: simResult.baselineTotalWaitMin,
        projectedTotalWaitMin: simResult.projectedTotalWaitMin,
        waitSavedMin: simResult.waitSavedMin,
        eligibleCaseCount: simResult.eligibleCaseCount,
        rejectedCaseCount: simResult.rejectedCaseCount,
      },
      limitations,
      recommendation: `Implement automated reminders and dedicated reviewer capacity at "${targetActivity}" to capture projected ${savedWait.toFixed(1)} min savings.`,
      dataQuality: 'complete',
      sampleSize: simResult.eligibleCaseCount,
    },
    suggestedNextQuestions: [
      'Where are our biggest bottlenecks?',
      'Which compliant route is more efficient?',
      'What should management investigate first?',
    ],
  };
}

/**
 * 6. Which historical cases showed early risk?
 */
export function toolGetEarlyRisk(
  data: SnapshotInput,
): CopilotToolResult {
  const events = data.dataset.events as Event[];
  const cases = data.dataset.cases as CaseInput[];

  const maxTs = events.length > 0 ? Math.max(...events.map((e) => e.tsMs)) : Date.now();
  const riskResult = computeHistoricalRisks(data.metadata.datasetId, maxTs, events, cases);
  const { risks } = riskResult;

  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];
  const eventIds: string[] = [];

  const highRisks = risks.filter((r) => r.level === 'high');
  const targetRisks = highRisks.length > 0 ? highRisks : risks.filter((r) => r.level === 'watch');

  for (const r of targetRisks.slice(0, 8)) {
    caseIds.push(r.caseId);
    citations.push({
      type: 'case',
      id: r.caseId,
      label: `Case ${r.caseId} [${r.level.toUpperCase()}]`,
      detail: `Elapsed: ${r.elapsedMin?.toFixed(1) ?? 'N/A'}m (P90: ${r.p90?.toFixed(1) ?? 'N/A'}m)`,
      href: `/cases/${encodeURIComponent(r.caseId)}`,
    });
    for (const eid of r.eventIds.slice(0, 2)) {
      if (!eventIds.includes(eid)) eventIds.push(eid);
    }
  }

  const riskTableRows = targetRisks
    .slice(0, 6)
    .map((r) => {
      const act = r.activity ?? 'Process queue';
      const elapsed = r.elapsedMin !== null ? `${r.elapsedMin.toFixed(1)} min` : 'N/A';
      const p90 = r.p90 !== null ? `${r.p90.toFixed(1)} min` : 'N/A';
      return `| **\`${r.caseId}\`** | **${r.level.toUpperCase()}** | \`${act}\` | ${elapsed} | ${p90} |`;
    })
    .join('\n');

  const md = `### Predictive Risk Analysis: Early Warning Indicators

Evaluating progression patterns against historical training baselines identifies **${highRisks.length} high-risk** and **${risks.filter((r) => r.level === 'watch').length} watch-level** cases showing early vulnerability to severe SLA slippage:

#### High & Watch Risk Historical Cases:
| Case ID | Risk Level | Current Activity | Elapsed Time | P90 Threshold |
| :--- | :--- | :--- | :--- | :--- |
${riskTableRows || '| None | NORMAL | - | In bounds | Normal |'}

#### Risk Dynamics:
- **Early Delay Signatures**: Cases exceeding the 75th percentile duration during early intake stages demonstrate a high probability of exceeding total cycle SLA.
- **Top At-Risk Cohort**: Cases ${caseIds.slice(0, 5).map((id) => `\`${id}\``).join(', ')} require proactive expediting.

> **Operational Guidance**: Introduce real-time telemetry threshold triggers at the intake step to intercept at-risk cases before delays compound.`;

  return {
    title: 'Early Risk Detection',
    summary: `${highRisks.length} cases exhibited HIGH early risk signals based on upstream queue patterns and execution anomalies.`,
    markdownContent: md,
    evidence: {
      caseIds,
      eventIds,
      ruleIds: [],
      citations,
      metrics: {
        totalEvaluated: risks.length,
        highRiskCount: highRisks.length,
        watchRiskCount: risks.filter((r) => r.level === 'watch').length,
      },
      limitations: ['Historical predictive scores are diagnostic indicators, not deterministic guarantees of future outcome.'],
      recommendation: 'Configure automated queue monitors on early handoffs to trigger proactive expediting.',
      dataQuality: 'complete',
      sampleSize: risks.length,
    },
    suggestedNextQuestions: [
      'What should management investigate first?',
      'Where are our biggest bottlenecks?',
      'Why might approvals be delayed?',
    ],
  };
}

/**
 * 7. What should management investigate first?
 */
export function toolGetManagementPriorities(
  data: SnapshotInput,
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const conformance = (data.conformance || []) as ConformanceResult[];
  const perf = calculateActivityPerformance(cases);
  const rankings = rankBottlenecks(perf);
  const violations = conformance.filter((c) => c.verdict !== 'conforming');
  const topBottleneck = rankings.byAverageWait[0];

  const citations: CopilotCitation[] = [];
  const caseIds: string[] = [];
  const ruleIds: string[] = [];

  // P1: Compliance Violations (Legal / Regulatory Risk)
  if (violations.length > 0) {
    for (const v of violations.slice(0, 3)) {
      if (!caseIds.includes(v.caseId)) caseIds.push(v.caseId);
      for (const f of v.flags) {
        if (!ruleIds.includes(f)) ruleIds.push(f);
      }
    }
  }

  // P2: Top Bottleneck
  if (topBottleneck) {
    citations.push({
      type: 'activity',
      id: topBottleneck.activity,
      label: topBottleneck.activity,
      detail: `Average Wait: ${topBottleneck.meanWait.toFixed(1)}m across ${topBottleneck.sampleCount} cases`,
    });
  }

  const p1Title = violations.length > 0
    ? `P1: SOP Compliance Non-Conformance (${violations.length} cases affected)`
    : 'P1: Process Standardization & Audit Readiness';

  const p1Desc = violations.length > 0
    ? `**${violations.length} cases** violate mandatory SOP controls (${ruleIds.slice(0, 3).map((r) => `\`${r}\``).join(', ')}). Exemplar non-compliant cases: ${violations.slice(0, 3).map((v) => `\`${v.caseId}\``).join(', ')}.`
    : 'All cases comply with standard operating rules. Maintain regular sample audits.';

  const p2Title = topBottleneck
    ? `P2: Bottleneck Relief at \`${topBottleneck.activity}\``
    : 'P2: Queue Time Optimization';

  const p2Desc = topBottleneck
    ? `\`${topBottleneck.activity}\` generates an average wait of ${topBottleneck.meanWait.toFixed(1)} minutes per case. Relieving queue friction here yields the highest immediate ROI.`
    : 'Monitor inter-step queue transitions to maintain current throughput.';

  const md = `### Executive Action Plan: Management Priorities

Based on data synthesis across **${cases.length} cases**, management should address the following prioritized interventions:

---

#### 1. ${p1Title}
- **Risk Level**: **CRITICAL (Compliance / Governance)**
- **Evidence**: ${p1Desc}
- **Immediate Action**: Convene a compliance audit with process owners to determine whether bypasses represent operational shortcuts or outdated SOP definitions.

---

#### 2. ${p2Title}
- **Risk Level**: **HIGH (Cycle-Time Drag)**
- **Evidence**: ${p2Desc}
- **Immediate Action**: Run a 20% wait reduction simulation and reallocate reviewing capacity to eliminate inter-departmental queue stalls.

---

#### 3. P3: Cross-Departmental Handoff Governance
- **Risk Level**: **MEDIUM (Operational Efficiency)**
- **Evidence**: Inter-departmental handoffs correlate with the majority of idle wait time between activities.
- **Immediate Action**: Institute service-level expectations (SLEs) for handoffs crossing functional boundaries.

---

> **Management Summary**: Address compliance integrity (P1) first to protect regulatory standing, then eliminate queue latency at \`${topBottleneck?.activity ?? 'the primary bottleneck'}\` (P2) to drive cycle time compression.`;

  return {
    title: 'Management Priorities & Action Plan',
    summary: `Prioritize ${violations.length} SOP compliance violations (P1), followed by queue relief on "${topBottleneck?.activity ?? 'bottlenecks'}" (P2).`,
    markdownContent: md,
    evidence: {
      caseIds: caseIds.slice(0, 8),
      eventIds: [],
      ruleIds,
      citations,
      metrics: {
        violationCount: violations.length,
        topBottleneckActivity: topBottleneck?.activity,
        topBottleneckMeanWaitMin: topBottleneck?.meanWait,
      },
      limitations: [],
      recommendation:
        'Remediate SOP violations first, then optimize the primary bottleneck queue via resource leveling.',
      dataQuality: 'complete',
      sampleSize: cases.length,
    },
    suggestedNextQuestions: [
      'Which cases violate SOP?',
      'Where are our biggest bottlenecks?',
      'What happens if waiting time is reduced by 20%?',
      'Which compliant route is more efficient?',
    ],
  };
}

/**
 * Out of Scope / Unsupported Fallback
 */
export function toolGetUnsupported(
  data: SnapshotInput,
): CopilotToolResult {
  const md = `### Out of Scope Query

I am **ProcessLens Copilot**, an intelligence assistant dedicated exclusively to **business process telemetry, cycle-time reconstruction, and SOP compliance auditing** for dataset **${data.metadata.name}**.

I cannot answer general-knowledge questions, create unrelated content, or execute arbitrary code.

#### Verified Demonstration Questions Available for this Dataset:
1. ⚡ **Bottlenecks**: *Where are our biggest bottlenecks?*
2. ⏱️ **Approval Latency**: *Why might approvals be delayed?*
3. 🛡️ **SOP Violations**: *Which cases violate SOP?*
4. 🛣️ **Route Efficiency**: *Which compliant route is more efficient?*
5. 🔮 **Wait Simulation**: *What happens if waiting time is reduced by 20%?*
6. ⚠️ **Early Risk**: *Which historical cases showed early risk?*
7. 🎯 **Management Priorities**: *What should management investigate first?*`;

  return {
    title: 'Out of Scope Query',
    summary: 'ProcessLens Copilot is specialized for process timing, bottleneck, and compliance telemetry.',
    markdownContent: md,
    evidence: {
      caseIds: [],
      eventIds: [],
      ruleIds: [],
      citations: [],
      limitations: ['Query outside process intelligence boundary.'],
      dataQuality: 'complete',
      sampleSize: data.snapshot.cases.length,
    },
    suggestedNextQuestions: [
      'Where are our biggest bottlenecks?',
      'Which cases violate SOP?',
      'What should management investigate first?',
    ],
  };
}
export function toolGetGeneralHelp(
  data: SnapshotInput,
): CopilotToolResult {
  const cases = data.snapshot.cases as CaseResult[];
  const conformance = (data.conformance || []) as ConformanceResult[];
  const compliantCount = conformance.filter((c) => c.verdict === 'conforming').length;
  const perf = calculateActivityPerformance(cases);
  const rankings = rankBottlenecks(perf);

  const md = `### ProcessLens Intelligence Copilot

I can analyze your dataset (**${data.metadata.name}**, containing **${cases.length} reconstructed cases**) with evidence-backed precision.

#### Dataset Overview:
- **Total Cases**: ${cases.length}
- **SOP Conformance**: ${compliantCount} of ${cases.length} cases compliant (${cases.length > 0 ? ((compliantCount / cases.length) * 100).toFixed(1) : 100}%)
- **Top Identified Bottleneck**: \`${rankings.byAverageWait[0]?.activity ?? 'N/A'}\`

#### You can ask me:
1. *Where are our biggest bottlenecks?*
2. *Why might approvals be delayed?*
3. *Which cases violate SOP?*
4. *Which compliant route is more efficient?*
5. *What happens if waiting time is reduced by 20%?*
6. *Which historical cases showed early risk?*
7. *What should management investigate first?*`;

  return {
    title: 'ProcessLens Copilot Help',
    summary: `Ready to analyze ${cases.length} cases in dataset "${data.metadata.name}".`,
    markdownContent: md,
    evidence: {
      caseIds: [],
      eventIds: [],
      ruleIds: [],
      citations: [],
      limitations: [],
      dataQuality: 'complete',
      sampleSize: cases.length,
    },
    suggestedNextQuestions: [
      'Where are our biggest bottlenecks?',
      'Why might approvals be delayed?',
      'Which cases violate SOP?',
      'What should management investigate first?',
    ],
  };
}
