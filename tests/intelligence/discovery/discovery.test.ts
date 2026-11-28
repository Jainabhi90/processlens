import { describe, it, expect } from 'vitest';
import type { CaseResult, SOPStep } from '../../../src/contracts';
import {
  createVariantKey,
  discoverVariants,
  discoverTransitionGraph,
  filterCases,
  analyzeProcess,
} from '../../../src/intelligence/discovery';

function createMockCase(
  caseId: string,
  path: string[],
  status: string = 'Completed',
  route: string = 'Standard',
  dataQuality: 'complete' | 'partial' | 'invalid' = 'complete'
): CaseResult {
  return {
    caseId,
    path,
    completedPath: status === 'Completed' ? path : [],
    activities: path.map((act, idx) => ({
      key: `${caseId}-act-${idx}`,
      name: act,
      startMs: 1000 + idx * 60000,
      endMs: 1000 + idx * 60000 + 30000,
      waitMin: 1,
      processMin: 0.5,
      startEventId: `ev-start-${idx}`,
      endEventId: `ev-end-${idx}`,
      flags: [],
    })),
    status,
    elapsedMin: path.length * 1.5,
    elapsedKind: 'final',
    longestWait: null,
    route,
    flags: [],
    evidenceIds: [],
    dataQuality,
  };
}

describe('Process Discovery (AR-01)', () => {
  it('handles empty datasets safely', () => {
    const summary = analyzeProcess([], []);
    expect(summary.totalCases).toBe(0);
    expect(summary.variants).toEqual([]);
    expect(summary.graph.nodes).toEqual([]);
    expect(summary.graph.edges).toEqual([]);
    expect(summary.graph.totalTransitions).toBe(0);
  });

  it('guarantees invariant discovery under shuffled input ordering', () => {
    const caseA1 = createMockCase('C1', ['Create', 'Approve', 'Pay']);
    const caseA2 = createMockCase('C2', ['Create', 'Approve', 'Pay']);
    const caseB1 = createMockCase('C3', ['Create', 'Reject']);

    const set1 = [caseA1, caseA2, caseB1];
    const set2 = [caseB1, caseA2, caseA1];

    const variants1 = discoverVariants(set1);
    const variants2 = discoverVariants(set2);
    expect(variants1).toEqual(variants2);

    const graph1 = discoverTransitionGraph(set1);
    const graph2 = discoverTransitionGraph(set2);
    expect(graph1).toEqual(graph2);
  });

  it('accurately calculates variant percentages and completed counts', () => {
    const cases = [
      createMockCase('C1', ['Start', 'StepA', 'End'], 'Completed'),
      createMockCase('C2', ['Start', 'StepA', 'End'], 'In progress'),
      createMockCase('C3', ['Start', 'StepA', 'End'], 'Completed'),
      createMockCase('C4', ['Start', 'StepB', 'End'], 'Completed'),
    ];

    const variants = discoverVariants(cases);
    expect(variants).toHaveLength(2);

    const topVariant = variants[0];
    expect(topVariant.path).toEqual(['Start', 'StepA', 'End']);
    expect(topVariant.caseCount).toBe(3);
    expect(topVariant.percentage).toBe(75);
    expect(topVariant.completedCaseCount).toBe(2);
    expect(topVariant.caseIds).toEqual(['C1', 'C2', 'C3']);

    const secondVariant = variants[1];
    expect(secondVariant.path).toEqual(['Start', 'StepB', 'End']);
    expect(secondVariant.caseCount).toBe(1);
    expect(secondVariant.percentage).toBe(25);
    expect(secondVariant.completedCaseCount).toBe(1);
  });

  it('handles repeated steps, self-loops, and repeated edges accurately', () => {
    // Case with self loop ('Review' -> 'Review') and repeated activity ('Edit' -> 'Review' -> 'Edit')
    const caseWithLoop = createMockCase('LOOP-1', [
      'Draft',
      'Review',
      'Review', // Self-loop
      'Edit',
      'Review', // Repeated visit to Review
      'Approve',
    ]);

    const graph = discoverTransitionGraph([caseWithLoop]);

    // Check self-loop edge
    const loopEdge = graph.edges.find((e) => e.source === 'Review' && e.target === 'Review');
    expect(loopEdge).toBeDefined();
    expect(loopEdge?.isSelfLoop).toBe(true);
    expect(loopEdge?.traversalCount).toBe(1);
    expect(loopEdge?.caseCount).toBe(1);

    // Check Review node total occurrences vs case count
    const reviewNode = graph.nodes.find((n) => n.activity === 'Review');
    expect(reviewNode).toBeDefined();
    expect(reviewNode?.caseCount).toBe(1);
    expect(reviewNode?.totalOccurrences).toBe(3); // 3 occurrences in LOOP-1

    // Check repeated edge across cases
    const case2 = createMockCase('LOOP-2', ['Review', 'Review', 'Approve']);
    const multiCaseGraph = discoverTransitionGraph([caseWithLoop, case2]);
    const multiLoopEdge = multiCaseGraph.edges.find((e) => e.source === 'Review' && e.target === 'Review');
    expect(multiLoopEdge?.traversalCount).toBe(2);
    expect(multiLoopEdge?.caseCount).toBe(2);
    expect(multiLoopEdge?.caseIds).toEqual(['LOOP-1', 'LOOP-2']);
  });

  it('distinguishes distinct cases using a transition from total traversals', () => {
    // In C1: A -> B occurs 2 times (A -> B -> A -> B)
    const case1 = createMockCase('C1', ['A', 'B', 'A', 'B']);
    // In C2: A -> B occurs 1 time
    const case2 = createMockCase('C2', ['A', 'B']);

    const graph = discoverTransitionGraph([case1, case2]);
    const edgeAB = graph.edges.find((e) => e.source === 'A' && e.target === 'B');

    expect(edgeAB).toBeDefined();
    expect(edgeAB?.caseCount).toBe(2); // C1 and C2
    expect(edgeAB?.traversalCount).toBe(3); // 2 in C1 + 1 in C2
  });

  it('keeps observed workflow data separate from SOP overlay data', () => {
    const cases = [createMockCase('C1', ['Intake', 'Review', 'Authorize'])];
    const sop: SOPStep[] = [
      { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
      { route: 'Standard', sequence: 2, activity: 'ComplianceCheck', control: 'Required' }, // Not in observed!
      { route: 'Standard', sequence: 3, activity: 'Authorize', control: 'Required' },
    ];

    const graph = discoverTransitionGraph(cases, sop);

    // Intake node is observed and marked inSop
    const intakeNode = graph.nodes.find((n) => n.activity === 'Intake');
    expect(intakeNode?.inSop).toBe(true);
    expect(intakeNode?.sopRequired).toBe(true);

    // Review node was observed but not in SOP
    const reviewNode = graph.nodes.find((n) => n.activity === 'Review');
    expect(reviewNode?.inSop).toBe(false);

    // Observed transition Intake -> Review is NOT in SOP
    const edgeIntakeReview = graph.edges.find((e) => e.source === 'Intake' && e.target === 'Review');
    expect(edgeIntakeReview?.inSop).toBe(false);
  });

  it('supports dataset and cohort filtering', () => {
    const c1 = createMockCase('C1', ['A', 'B'], 'Completed', 'Standard', 'complete');
    const c2 = createMockCase('C2', ['A', 'C'], 'In progress', 'Standard', 'partial');
    const c3 = createMockCase('C3', ['A', 'B'], 'Completed', 'FastTrack', 'complete');

    const cases = [c1, c2, c3];

    // Filter by status
    const completedCases = filterCases(cases, { status: 'Completed' });
    expect(completedCases.map((c) => c.caseId)).toEqual(['C1', 'C3']);

    // Filter by route
    const standardCases = filterCases(cases, { route: 'Standard' });
    expect(standardCases.map((c) => c.caseId)).toEqual(['C1', 'C2']);

    // Filter by data quality
    const completeQuality = filterCases(cases, { dataQuality: 'complete' });
    expect(completeQuality.map((c) => c.caseId)).toEqual(['C1', 'C3']);

    // Filter by variantKey
    const variantKey = createVariantKey(['A', 'B']);
    const variantCases = filterCases(cases, { variantKey });
    expect(variantCases.map((c) => c.caseId)).toEqual(['C1', 'C3']);
  });

  it('preserves collision resistance for sequence keys', () => {
    const key1 = createVariantKey(['A', 'B,C', 'D']);
    const key2 = createVariantKey(['A,B', 'C', 'D']);
    expect(key1).not.toBe(key2);

    const emptyKey = createVariantKey([]);
    expect(emptyKey).toBe('__empty__');
  });
});
