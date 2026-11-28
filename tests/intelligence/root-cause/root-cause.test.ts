import { describe, it, expect } from 'vitest';
import type { CaseResult, CaseInput, Event, SOPStep } from '../../../src/contracts';
import {
  investigateRootCauses,
  classifyCaseDelays,
  analyzeDepartmentHandoffs,
  analyzeCohortComparisons,
  analyzeReworkBottlenecks,
  analyzeRouteDeviationImpact,
  compareCohortMetrics,
  cleanDurations,
  welchTTest,
  calculateCohensD,
  twoProportionZTest,
} from '../../../src/intelligence/root-cause';

// Helper to generate minimal valid CaseResult
function makeCase(
  caseId: string,
  elapsedMin: number | null,
  path: string[],
  options: {
    route?: string;
    activities?: CaseResult['activities'];
    flags?: string[];
    evidenceIds?: string[];
  } = {}
): CaseResult {
  const activities =
    options.activities ??
    path.map((name, idx) => ({
      key: `step-${caseId}-${idx}`,
      name,
      startMs: idx * 60000,
      endMs: (idx + 1) * 60000,
      waitMin: 10,
      processMin: 5,
      startEventId: `ev-${caseId}-${idx}-start`,
      endEventId: `ev-${caseId}-${idx}-end`,
      flags: [],
    }));

  return {
    caseId,
    path,
    completedPath: path,
    activities,
    status: elapsedMin !== null ? 'Completed' : 'Unknown',
    elapsedMin,
    elapsedKind: elapsedMin !== null ? 'final' : 'unknown',
    longestWait: null,
    route: options.route ?? 'Standard',
    flags: options.flags ?? [],
    evidenceIds: options.evidenceIds ?? activities.flatMap((a) => [a.startEventId!, a.endEventId!]),
    dataQuality: 'complete',
  };
}

describe('AR-03: Root Cause Investigation', () => {
  describe('Statistical Foundations & Timing Metrics', () => {
    it('preserves zero (0) as a valid measured duration and excludes invalid/null timings', () => {
      const raw = [0, 10, null, -5, undefined, 20, NaN, Infinity, -Infinity, 0];
      const cleaned = cleanDurations(raw);
      expect(cleaned).toEqual([0, 10, 20, 0]);
      expect(cleaned.length).toBe(4);
    });

    it('calculates Welch t-test and effect size for unequal variances', () => {
      const sampleA = [100, 105, 110, 115, 120];
      const sampleB = [20, 25, 30, 35, 40];
      const result = welchTTest(sampleA, sampleB);
      expect(result.t).toBeGreaterThan(0);
      expect(result.pValue).toBeLessThan(0.01);

      const d = calculateCohensD(sampleA, sampleB);
      expect(d).toBeGreaterThan(2.0); // large effect size
    });

    it('calculates two-proportion z-test accurately', () => {
      // 8 of 10 vs 2 of 10
      const result = twoProportionZTest(8, 10, 2, 10);
      expect(result.diff).toBe(0.6);
      expect(result.pValue).toBeLessThan(0.05);
    });
  });

  describe('Large versus Small Cohorts & Minimum Sample-Size Rule', () => {
    it('flags insufficient evidence when cohorts are below minimum sample threshold', () => {
      // 3 delayed cases, 3 baseline cases (minSampleSize = 5)
      const delayed = [100, 110, 120];
      const baseline = [20, 25, 30];

      const stats = compareCohortMetrics('Wait Time', delayed, baseline, 5);
      expect(stats.delayedSampleSize).toBe(3);
      expect(stats.baselineSampleSize).toBe(3);
      expect(stats.minSampleSizeRequired).toBe(5);
      expect(stats.hasSufficientEvidence).toBe(false);
    });

    it('confirms sufficient evidence when cohort sample size meets or exceeds threshold', () => {
      const delayed = [100, 105, 110, 115, 120, 125];
      const baseline = [20, 22, 25, 28, 30, 32];

      const stats = compareCohortMetrics('Wait Time', delayed, baseline, 5);
      expect(stats.delayedSampleSize).toBe(6);
      expect(stats.baselineSampleSize).toBe(6);
      expect(stats.hasSufficientEvidence).toBe(true);
    });

    it('marks hypothesis status as insufficient_sample when sample size is too small', () => {
      // Create 3 cases in Dept A and 3 in Dept B
      const cases: CaseResult[] = [];
      const events: Event[] = [];

      for (let i = 1; i <= 3; i++) {
        cases.push(makeCase(`C-A-${i}`, 100, ['Submit', 'Review']));
        events.push({
          eventId: `E-A-${i}`,
          caseId: `C-A-${i}`,
          activity: 'Submit',
          lifecycle: 'Complete',
          tsMs: 1000,
          actorId: null,
          department: 'IntakeDept',
          system: 'CRM',
          stepInstance: `step-C-A-${i}-0`,
          sourceRow: i,
        });
      }

      for (let i = 1; i <= 3; i++) {
        cases.push(makeCase(`C-B-${i}`, 20, ['Submit', 'Review']));
        events.push({
          eventId: `E-B-${i}`,
          caseId: `C-B-${i}`,
          activity: 'Submit',
          lifecycle: 'Complete',
          tsMs: 1000,
          actorId: null,
          department: 'FastDept',
          system: 'CRM',
          stepInstance: `step-C-B-${i}-0`,
          sourceRow: i + 3,
        });
      }

      const summary = investigateRootCauses(cases, [], events, [], { minSampleSize: 5 });
      expect(summary.insufficientEvidenceCount).toBeGreaterThan(0);

      const deptHyp = summary.hypotheses.find((h) => h.id.includes('INTAKEDEPT'));
      expect(deptHyp).toBeDefined();
      expect(deptHyp?.status).toBe('insufficient_sample');
      expect(deptHyp?.supportingStatistics.hasSufficientEvidence).toBe(false);
    });
  });

  describe('Equal Distributions & Spurious Hypothesis Prevention', () => {
    it('produces no root-cause hypothesis (or flags no_significant_difference) when cohorts have equal distributions', () => {
      const cases: CaseResult[] = [];
      const caseInputs: CaseInput[] = [];

      // Create 10 High Priority and 10 Low Priority cases with identical elapsed duration (50 min each)
      for (let i = 1; i <= 10; i++) {
        const idHigh = `C-HIGH-${i}`;
        cases.push(makeCase(idHigh, 50, ['StepA', 'StepB']));
        caseInputs.push({
          caseId: idHigh,
          openedAtMs: 0,
          status: 'Completed',
          routeAuthorization: 'Auth',
          priority: 'High',
          complexity: 'Normal',
          channel: 'Web',
          site: 'HQ',
        });

        const idLow = `C-LOW-${i}`;
        cases.push(makeCase(idLow, 50, ['StepA', 'StepB']));
        caseInputs.push({
          caseId: idLow,
          openedAtMs: 0,
          status: 'Completed',
          routeAuthorization: 'Auth',
          priority: 'Low',
          complexity: 'Normal',
          channel: 'Web',
          site: 'HQ',
        });
      }

      const { cohortComparisons, hypotheses } = analyzeCohortComparisons(cases, caseInputs, [], {
        minSampleSize: 5,
      });

      const priorityComp = cohortComparisons.filter((c) => c.dimension === 'priority');
      expect(priorityComp).toHaveLength(2);

      // Both cohorts have identical mean elapsed 50 min, difference is 0
      for (const h of hypotheses) {
        if (h.id.includes('PRIORITY')) {
          expect(h.status).toBe('no_significant_difference');
          expect(h.supportingStatistics.differenceMean).toBe(0);
        }
      }
    });
  });

  describe('Department Handoff Comparisons', () => {
    it('analyzes department handoffs and their association with increased waiting time, rework, and route deviations', () => {
      const cases: CaseResult[] = [];
      const events: Event[] = [];

      // Cohort 1: 6 Cases with multi-department handoffs (Intake -> Approval), high wait (80 min), and rework
      for (let i = 1; i <= 6; i++) {
        const caseId = `C-MULTI-${i}`;
        const activities = [
          {
            key: `act-${caseId}-1`,
            name: 'Intake',
            startMs: 0,
            endMs: 1000,
            waitMin: 10,
            processMin: 5,
            startEventId: `ev-${caseId}-1a`,
            endEventId: `ev-${caseId}-1b`,
            flags: [],
          },
          {
            key: `act-${caseId}-2`,
            name: 'Approval',
            startMs: 5000,
            endMs: 6000,
            waitMin: 70, // high wait on handoff
            processMin: 5,
            startEventId: `ev-${caseId}-2a`,
            endEventId: `ev-${caseId}-2b`,
            flags: [],
          },
          {
            key: `act-${caseId}-3`,
            name: 'Intake', // rework!
            startMs: 7000,
            endMs: 8000,
            waitMin: 5,
            processMin: 5,
            startEventId: `ev-${caseId}-3a`,
            endEventId: `ev-${caseId}-3b`,
            flags: [],
          },
        ];
        cases.push(makeCase(caseId, 95, ['Intake', 'Approval', 'Intake'], { activities }));

        events.push(
          {
            eventId: `ev-${caseId}-1a`,
            caseId,
            activity: 'Intake',
            lifecycle: 'Start',
            tsMs: 0,
            actorId: null,
            department: 'Procurement',
            system: 'ERP',
            stepInstance: `act-${caseId}-1`,
            sourceRow: i,
          },
          {
            eventId: `ev-${caseId}-2a`,
            caseId,
            activity: 'Approval',
            lifecycle: 'Start',
            tsMs: 5000,
            actorId: null,
            department: 'Finance', // handoff to Finance!
            system: 'ERP',
            stepInstance: `act-${caseId}-2`,
            sourceRow: i + 10,
          },
          {
            eventId: `ev-${caseId}-3a`,
            caseId,
            activity: 'Intake',
            lifecycle: 'Start',
            tsMs: 7000,
            actorId: null,
            department: 'Procurement', // handoff back to Procurement!
            system: 'ERP',
            stepInstance: `act-${caseId}-3`,
            sourceRow: i + 20,
          }
        );
      }

      // Cohort 2: 6 Cases single department (all Procurement), low wait (15 min), no rework
      for (let i = 1; i <= 6; i++) {
        const caseId = `C-SINGLE-${i}`;
        const activities = [
          {
            key: `act-${caseId}-1`,
            name: 'Intake',
            startMs: 0,
            endMs: 1000,
            waitMin: 10,
            processMin: 5,
            startEventId: `ev-${caseId}-1a`,
            endEventId: `ev-${caseId}-1b`,
            flags: [],
          },
          {
            key: `act-${caseId}-2`,
            name: 'Approval',
            startMs: 2000,
            endMs: 3000,
            waitMin: 5,
            processMin: 5,
            startEventId: `ev-${caseId}-2a`,
            endEventId: `ev-${caseId}-2b`,
            flags: [],
          },
        ];
        cases.push(makeCase(caseId, 25, ['Intake', 'Approval'], { activities }));

        events.push(
          {
            eventId: `ev-${caseId}-1a`,
            caseId,
            activity: 'Intake',
            lifecycle: 'Start',
            tsMs: 0,
            actorId: null,
            department: 'Procurement',
            system: 'ERP',
            stepInstance: `act-${caseId}-1`,
            sourceRow: i + 30,
          },
          {
            eventId: `ev-${caseId}-2a`,
            caseId,
            activity: 'Approval',
            lifecycle: 'Start',
            tsMs: 2000,
            actorId: null,
            department: 'Procurement', // same department, no handoff!
            system: 'ERP',
            stepInstance: `act-${caseId}-2`,
            sourceRow: i + 40,
          }
        );
      }

      const sopSteps: SOPStep[] = [
        { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
        { route: 'Standard', sequence: 2, activity: 'Approval', control: 'Required' },
      ];

      const { report, hypotheses } = analyzeDepartmentHandoffs(cases, events, sopSteps, 5);

      expect(report.casesWithHandoffsCount).toBe(6);
      expect(report.casesWithoutHandoffsCount).toBe(6);
      expect(report.totalHandoffs).toBeGreaterThan(0);
      expect(report.meanWaitWithHandoffs).toBeGreaterThan(report.meanWaitWithoutHandoffs!);
      expect(report.reworkRateWithHandoffs).toBe(100);
      expect(report.reworkRateWithoutHandoffs).toBe(0);

      // Verify handoff pairs
      const pToF = report.handoffsByPair.find(
        (p) => p.fromDepartment === 'Procurement' && p.toDepartment === 'Finance'
      );
      expect(pToF).toBeDefined();
      expect(pToF?.caseCount).toBe(6);
      expect(pToF?.averageWaitMin).toBe(70);

      // Verify handoff hypotheses
      const waitHyp = hypotheses.find((h) => h.id === 'HYP-HANDOFF-WAIT-01');
      expect(waitHyp).toBeDefined();
      expect(waitHyp?.status).toBe('sufficient_evidence');
      expect(waitHyp?.supportingStatistics.differenceMean).toBeGreaterThan(0);

      const reworkHyp = hypotheses.find((h) => h.id === 'HYP-HANDOFF-REWORK-02');
      expect(reworkHyp).toBeDefined();
      expect(reworkHyp?.status).toBe('sufficient_evidence');
    });
  });

  describe('Repeated Activities and Rework Analysis', () => {
    it('accurately identifies repeated activities and associates rework with cycle elongation', () => {
      const cases: CaseResult[] = [];

      // 6 Cases with rework on "Verification" (average elapsed 120 min)
      for (let i = 1; i <= 6; i++) {
        cases.push(
          makeCase(`C-REW-${i}`, 120, ['Intake', 'Verification', 'Review', 'Verification'])
        );
      }

      // 6 Cases without rework (average elapsed 40 min)
      for (let i = 1; i <= 6; i++) {
        cases.push(makeCase(`C-NOREW-${i}`, 40, ['Intake', 'Verification', 'Review']));
      }

      const hypotheses = analyzeReworkBottlenecks(cases, { minSampleSize: 5 });
      const verifHyp = hypotheses.find((h) => h.id.includes('VERIFICATION'));

      expect(verifHyp).toBeDefined();
      expect(verifHyp?.category).toBe('rework_loop');
      expect(verifHyp?.status).toBe('sufficient_evidence');
      expect(verifHyp?.supportingStatistics.delayedCohortMean).toBe(120);
      expect(verifHyp?.supportingStatistics.baselineCohortMean).toBe(40);
      expect(verifHyp?.supportingStatistics.differenceMean).toBe(80);
      expect(verifHyp?.sourceCaseIds).toHaveLength(6);
      expect(verifHyp?.activityNames).toContain('Verification');
    });
  });

  describe('Route Deviations Analysis', () => {
    it('detects route deviations and compares duration against conforming cases', () => {
      const cases: CaseResult[] = [];
      const sopSteps: SOPStep[] = [
        { route: 'Standard', sequence: 1, activity: 'A', control: 'Required' },
        { route: 'Standard', sequence: 2, activity: 'B', control: 'Required' },
      ];

      // 6 cases conforming: path ['A', 'B'], elapsed 30
      for (let i = 1; i <= 6; i++) {
        cases.push(makeCase(`C-CONF-${i}`, 30, ['A', 'B']));
      }

      // 6 cases deviating: path ['A', 'X_UNPLANNED', 'B'], elapsed 90
      for (let i = 1; i <= 6; i++) {
        cases.push(makeCase(`C-DEV-${i}`, 90, ['A', 'X_UNPLANNED', 'B']));
      }

      const hypotheses = analyzeRouteDeviationImpact(cases, sopSteps, { minSampleSize: 5 });
      expect(hypotheses).toHaveLength(1);
      const devHyp = hypotheses[0];

      expect(devHyp.category).toBe('route_deviation');
      expect(devHyp.status).toBe('sufficient_evidence');
      expect(devHyp.supportingStatistics.differenceMean).toBe(60);
      expect(devHyp.sourceCaseIds).toHaveLength(6);
    });
  });

  describe('Missing Metadata and Robust Unknown Semantics', () => {
    it('safely handles missing department, site, priority, complexity, and channel fields without throwing', () => {
      // Cases with incomplete or missing CaseInput and Event metadata
      const cases: CaseResult[] = [
        makeCase('C-PARTIAL-1', 45, ['A', 'B']),
        makeCase('C-PARTIAL-2', 75, ['A', 'B']),
      ];

      const caseInputs: CaseInput[] = [
        {
          caseId: 'C-PARTIAL-1',
          openedAtMs: 0,
          status: 'Completed',
          routeAuthorization: 'Unknown',
          priority: '', // empty priority
          complexity: '   ', // whitespace complexity
          channel: '',
          site: '',
        },
        // C-PARTIAL-2 has no entry in caseInputs
      ];

      const events: Event[] = [
        {
          eventId: 'E-1',
          caseId: 'C-PARTIAL-1',
          activity: 'A',
          lifecycle: 'Complete',
          tsMs: 100,
          actorId: null,
          department: '', // empty department
          system: 'ERP',
          stepInstance: 's1',
          sourceRow: 1,
        },
      ];

      expect(() => {
        const result = investigateRootCauses(cases, caseInputs, events);
        expect(result.totalCasesAnalyzed).toBe(2);
        // Look for 'Unknown' groupings
        const unknownCohort = result.cohortComparisons.find((c) => c.groupKey === 'Unknown');
        expect(unknownCohort).toBeDefined();
      }).not.toThrow();
    });
  });

  describe('Null, Invalid, and Measured Zero Timings', () => {
    it('properly segregates null and unknown elapsed cases and preserves measured zero', () => {
      const cases: CaseResult[] = [
        makeCase('C-ZERO', 0, ['A']),
        makeCase('C-NORMAL', 50, ['A']),
        makeCase('C-NULL', null, ['A']),
        makeCase('C-NEGATIVE', -20, ['A']),
      ];

      const { delayedCases, baselineCases, unknownCases, delayThresholdMin } = classifyCaseDelays(
        cases,
        { explicitDelayThresholdMin: 25 }
      );

      expect(delayThresholdMin).toBe(25);
      expect(delayedCases.map((c) => c.caseId)).toEqual(['C-NORMAL']);
      expect(baselineCases.map((c) => c.caseId)).toEqual(['C-ZERO']);
      expect(unknownCases.map((c) => c.caseId).sort()).toEqual(['C-NEGATIVE', 'C-NULL']);
    });
  });

  describe('Source Case Linkage & Separation of Required Sections', () => {
    it('ensures every result separates observed finding, statistics, hypothesis, limitation, and human investigation with source linkages', () => {
      const cases: CaseResult[] = [];
      for (let i = 1; i <= 6; i++) {
        cases.push(makeCase(`C-CASE-${i}`, 100 + i, ['StepX', 'StepY']));
      }
      for (let i = 1; i <= 6; i++) {
        cases.push(makeCase(`C-BASE-${i}`, 20 + i, ['StepX']));
      }

      const summary = investigateRootCauses(cases, [], [], [], { minSampleSize: 5 });
      expect(summary.hypotheses.length).toBeGreaterThan(0);

      for (const h of summary.hypotheses) {
        // 1. Observed finding
        expect(h.observedFinding).toBeDefined();
        expect(typeof h.observedFinding).toBe('string');
        expect(h.observedFinding.length).toBeGreaterThan(10);

        // 2. Supporting statistics
        expect(h.supportingStatistics).toBeDefined();
        expect(typeof h.supportingStatistics.metricName).toBe('string');
        expect(h.supportingStatistics.delayedSampleSize).toBeGreaterThanOrEqual(0);

        // 3. Hypothesis
        expect(h.hypothesis).toBeDefined();
        expect(typeof h.hypothesis).toBe('string');
        expect(h.hypothesis.length).toBeGreaterThan(10);

        // 4. Limitation
        expect(h.limitation).toBeDefined();
        expect(typeof h.limitation).toBe('string');
        expect(h.limitation.length).toBeGreaterThan(10);

        // 5. Recommended human investigation
        expect(h.recommendedHumanInvestigation).toBeDefined();
        expect(typeof h.recommendedHumanInvestigation).toBe('string');
        expect(h.recommendedHumanInvestigation.length).toBeGreaterThan(10);

        // Source case linkage
        expect(Array.isArray(h.sourceCaseIds)).toBe(true);
        expect(h.sourceCaseIds.length).toBeGreaterThan(0);

        // Activity names
        expect(Array.isArray(h.activityNames)).toBe(true);

        // Evidence IDs
        expect(Array.isArray(h.evidenceIds)).toBe(true);
      }
    });
  });

  describe('Non-Causal Language & Safety Invariants', () => {
    it('never uses forbidden causal assertions and avoids individual employee blame', () => {
      const cases: CaseResult[] = [];
      const events: Event[] = [];

      for (let i = 1; i <= 8; i++) {
        cases.push(makeCase(`C-${i}`, 100, ['Task1', 'Task2']));
        events.push({
          eventId: `EV-${i}`,
          caseId: `C-${i}`,
          activity: 'Task1',
          lifecycle: 'Complete',
          tsMs: 1000,
          actorId: `ACTOR-${i % 2}`, // actor IDs present
          department: i % 2 === 0 ? 'DeptA' : 'DeptB',
          system: 'Sys',
          stepInstance: `s-${i}`,
          sourceRow: i,
        });
      }

      const summary = investigateRootCauses(cases, [], events, [], { minSampleSize: 5 });

      const forbiddenCausalWords = [
        /\bcaused by\b/i,
        /\bcauses\b/i,
        /\bresponsible for the delay\b/i,
        /\bproves that\b/i,
        /\bfault of\b/i,
        /\blazy\b/i,
        /\binefficient worker\b/i,
        /\bpoor employee performance\b/i,
        /\bunderperforming employee\b/i,
        /\bblame\b/i,
      ];

      for (const h of summary.hypotheses) {
        const combinedText = `${h.observedFinding} ${h.hypothesis} ${h.limitation} ${h.recommendedHumanInvestigation}`;
        for (const pattern of forbiddenCausalWords) {
          expect(combinedText).not.toMatch(pattern);
        }

        // Verify actor IDs are never exposed as conclusions or blame
        expect(h.hypothesis).not.toMatch(/ACTOR-/);
        expect(h.observedFinding).not.toMatch(/ACTOR-/);

        // Verify cautious hypothesis language is present
        expect(
          combinedText.includes('correlation') ||
            combinedText.includes('associated') ||
            combinedText.includes('observed')
        ).toBe(true);
      }
    });
  });
});
