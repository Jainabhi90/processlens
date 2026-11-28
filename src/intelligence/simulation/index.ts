import type { Activity, CaseResult } from '../../contracts';

export interface ReduceWaitIntervention { activity: string; fraction: number; }
export interface SimulationCaseResult { caseId: string; eligible: boolean; reason: string | null; baselineElapsedMin: number | null; projectedElapsedMin: number | null; baselineWaitMin: number | null; projectedWaitMin: number | null; waitSavedMin: number | null; }
export interface SimulationResult { intervention: ReduceWaitIntervention; eligibleCaseCount: number; rejectedCaseCount: number; baselineTotalWaitMin: number | null; projectedTotalWaitMin: number | null; waitSavedMin: number | null; cases: SimulationCaseResult[]; assumptions: string[]; }

export function validateReduceWaitIntervention(intervention: ReduceWaitIntervention): string | null {
  if (!intervention.activity.trim()) return 'Activity is required.';
  if (!Number.isFinite(intervention.fraction) || intervention.fraction < 0 || intervention.fraction > 1) return 'Fraction must be a finite number between 0 and 1.';
  return null;
}

function validWaits(c: CaseResult, activity: string): Activity[] { return c.activities.filter((a) => a.name === activity && typeof a.waitMin === 'number' && Number.isFinite(a.waitMin) && a.waitMin >= 0); }
function totalWait(c: CaseResult): number | null { const waits = c.activities.map((a) => a.waitMin).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0); return waits.length ? waits.reduce((sum, value) => sum + value, 0) : null; }
function projectedElapsed(c: CaseResult, activity: string, fraction: number): number | null { if (c.elapsedMin === null || c.elapsedKind === 'unknown' || !Number.isFinite(c.elapsedMin)) return null; const reductions = validWaits(c, activity).reduce((sum, a) => sum + (a.waitMin as number) * fraction, 0); return Math.max(0, c.elapsedMin - reductions); }

export function simulateReduceWait(cases: CaseResult[], intervention: ReduceWaitIntervention): SimulationResult {
  const validationError = validateReduceWaitIntervention(intervention); if (validationError) throw new Error(validationError);
  const results = cases.map((c): SimulationCaseResult => { const matchingWaits = validWaits(c, intervention.activity); const baselineWait = totalWait(c); const eligible = matchingWaits.length > 0 && c.dataQuality === 'complete' && !c.flags.some((f) => f === 'EVIDENCE_GAP' || f === 'OVERLAP'); if (!eligible) return { caseId: c.caseId, eligible: false, reason: matchingWaits.length === 0 ? 'No valid eligible wait for selected activity.' : 'Case evidence is incomplete or overlapping.', baselineElapsedMin: c.elapsedMin, projectedElapsedMin: c.elapsedMin, baselineWaitMin: baselineWait, projectedWaitMin: baselineWait, waitSavedMin: 0 }; const saved = matchingWaits.reduce((sum, a) => sum + (a.waitMin as number) * intervention.fraction, 0); return { caseId: c.caseId, eligible: true, reason: null, baselineElapsedMin: c.elapsedMin, projectedElapsedMin: projectedElapsed(c, intervention.activity, intervention.fraction), baselineWaitMin: baselineWait, projectedWaitMin: baselineWait === null ? null : baselineWait - saved, waitSavedMin: saved }; });
  const eligible = results.filter((r) => r.eligible); const sum = (values: (number | null)[]) => { const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)); return valid.length ? valid.reduce((a, b) => a + b, 0) : null; }; const baselineTotalWaitMin = sum(eligible.map((r) => r.baselineWaitMin)); const projectedTotalWaitMin = sum(eligible.map((r) => r.projectedWaitMin));
  return { intervention: { ...intervention }, eligibleCaseCount: eligible.length, rejectedCaseCount: results.length - eligible.length, baselineTotalWaitMin, projectedTotalWaitMin, waitSavedMin: baselineTotalWaitMin === null || projectedTotalWaitMin === null ? null : baselineTotalWaitMin - projectedTotalWaitMin, cases: results, assumptions: ['Only valid non-negative waits for the selected activity are reduced.', 'Source cases and persisted snapshots are never mutated.', 'Projected elapsed time is a mathematical queue-time projection, not a financial or causal guarantee.', 'Overlapping or incomplete evidence is rejected from the eligible population.'] };
}
