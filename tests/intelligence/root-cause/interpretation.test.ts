import { describe, expect, it } from 'vitest';
import type { CaseInput, CaseResult } from '../../../src/contracts';
import { analyzeCohortComparisons } from '../../../src/intelligence/root-cause';

function cohort() {
  const cases: CaseResult[] = Array.from({ length: 10 }, (_, i) => ({
    caseId: `C${i}`, path: ['Check'], completedPath: ['Check'], activities: [],
    status: 'Completed', elapsedMin: i < 5 ? 100 + i : 200 + i - 5,
    elapsedKind: 'final', longestWait: null, route: 'Standard', flags: [], evidenceIds: [], dataQuality: 'complete',
  }));
  const inputs: CaseInput[] = cases.map((c, i) => ({
    caseId: c.caseId, status: 'Completed', openedAtMs: 0, routeAuthorization: 'Standard',
    priority: i < 5 ? 'Low' : 'High', complexity: 'Simple', site: 'Mumbai', channel: 'Portal',
  }));
  return { cases, inputs };
}
describe('Evidence-backed interpretation', () => {
  it('describes a faster cohort as shorter, never as longer', () => {
    const { cases, inputs } = cohort();
    const analysis = analyzeCohortComparisons(cases, inputs);
    const shorter = analysis.hypotheses.find(h => h.title.includes('Priority') && h.title.includes('Low'))!;
    expect(shorter.status).toBe('sufficient_evidence');
    expect(shorter.supportingStatistics.differenceMean).toBe(-100);
    expect(shorter.hypothesis).toContain('shorter observed elapsed durations');
    const longer = analysis.hypotheses.find(h => h.title.includes('Priority') && h.title.includes('High'))!;
    expect(longer.hypothesis).toContain('longer observed elapsed durations');
  });
  it('does not invent a comparison when the baseline cohort is empty', () => {
    const { cases, inputs } = cohort();
    const finding = analyzeCohortComparisons(cases, inputs).hypotheses.find(h => h.title.includes('Site'))!;
    expect(finding.status).toBe('insufficient_sample');
    expect(finding.observedFinding).toContain('not measurable');
    expect(finding.hypothesis).toContain('insufficient comparison evidence');
    expect(finding.recommendedHumanInvestigation).toContain('Collect more comparable cases');
    expect(finding.hypothesis).not.toContain('correlate with longer');
  });
});
