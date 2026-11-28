import { describe, expect, it } from 'vitest';
import type { CaseResult, ConformanceResult } from '../../../src/contracts';
import { complianceGuard } from '../../../src/core/compliance';
import { evaluateRouteMetrics } from '../../../src/intelligence/optimization';
import * as simulationModule from '../../../src/intelligence/simulation';
import {
  canonicalCaseInput,
  canonicalCompletedCaseResult,
  canonicalConformanceResult,
  canonicalSOP,
  createCohort,
} from '../fixtures/ag02/canonical-fixtures';

const executeSimulation: unknown = (simulationModule as Record<string, unknown>).executeSimulation;
const isCaseEligibleForSimulation: unknown = (simulationModule as Record<string, unknown>).isCaseEligibleForSimulation;

describe('Simulation & Optimization Canonical Algorithms Acceptance (C12–C17)', () => {
  const baseSimulationRequest = {
    interventions: [{ kind: 'reduceWait' as const, activity: 'B', fraction: 0.5 }],
    filter: {},
  };

  describe('C12: Simulation delta calculation (projected minus baseline)', () => {
    it('computes negative delta for duration reductions with full precision', () => {
      if (typeof executeSimulation !== 'function') {
        throw new Error('BLOCKED: executeSimulation interface is missing from src/intelligence/simulation');
      }

      const result = (executeSimulation as (
        cases: CaseResult[],
        req: unknown,
        inputs: unknown[],
        sop: unknown[],
        confs: unknown[]
      ) => { delta: { medianElapsedMin: number; queueMin: number } })(
        [canonicalCompletedCaseResult],
        baseSimulationRequest,
        [canonicalCaseInput],
        canonicalSOP,
        [canonicalConformanceResult]
      );

      // Baseline elapsed is 4 min (240s). Activity B has waitMin 1 min.
      // Reducing wait by 0.5 gives delta = projected - baseline = -0.5
      expect(result.delta.medianElapsedMin).toBe(-0.5);
      expect(result.delta.queueMin).toBe(-0.5);
    });

    it('guarantees identity and zero delta for fraction=0 without mutating source', () => {
      if (typeof executeSimulation !== 'function') {
        throw new Error('BLOCKED: executeSimulation interface is missing from src/intelligence/simulation');
      }

      const clonedCase = structuredClone(canonicalCompletedCaseResult);
      const zeroRequest = {
        ...baseSimulationRequest,
        interventions: [{ kind: 'reduceWait' as const, activity: 'B', fraction: 0 }],
      };

      const result = (executeSimulation as (
        cases: CaseResult[],
        req: unknown,
        inputs: unknown[],
        sop: unknown[],
        confs: unknown[]
      ) => { baseline: unknown; projected: unknown; affectedCaseIds: string[] })(
        [clonedCase],
        zeroRequest,
        [canonicalCaseInput],
        canonicalSOP,
        [canonicalConformanceResult]
      );

      expect(result.baseline).toEqual(result.projected);
      expect(result.affectedCaseIds).toEqual([]);
      expect(clonedCase).toEqual(canonicalCompletedCaseResult);
    });
  });

  describe('C13: Conformance-aware simulation eligibility (canonical review rejected)', () => {
    it('rejects case with verdict "review" and flag "REQUIRED_STEP_GAP"', () => {
      if (typeof isCaseEligibleForSimulation !== 'function') {
        throw new Error('BLOCKED: isCaseEligibleForSimulation interface is missing from src/intelligence/simulation');
      }

      const reviewConformance: ConformanceResult = {
        ...canonicalConformanceResult,
        verdict: 'review',
        flags: ['REQUIRED_STEP_GAP'],
      };

      const eligibility = (isCaseEligibleForSimulation as (c: CaseResult, conf: ConformanceResult) => { eligible: boolean })(
        canonicalCompletedCaseResult,
        reviewConformance
      );
      expect(eligibility.eligible).toBe(false);
    });
  });

  describe('C14: Unknown elapsed duration rejection in simulation', () => {
    it('rejects case where elapsedMin is null', () => {
      if (typeof isCaseEligibleForSimulation !== 'function') {
        throw new Error('BLOCKED: isCaseEligibleForSimulation interface is missing from src/intelligence/simulation');
      }

      const caseWithNullElapsed: CaseResult = {
        ...canonicalCompletedCaseResult,
        elapsedMin: null,
      };

      const eligibility = (isCaseEligibleForSimulation as (c: CaseResult, conf: ConformanceResult) => { eligible: boolean })(
        caseWithNullElapsed,
        canonicalConformanceResult
      );
      expect(eligibility.eligible).toBe(false);
    });

    it('rejects case where elapsedMin is NaN or non-finite', () => {
      if (typeof isCaseEligibleForSimulation !== 'function') {
        throw new Error('BLOCKED: isCaseEligibleForSimulation interface is missing from src/intelligence/simulation');
      }

      const caseWithNaNDuration: CaseResult = {
        ...canonicalCompletedCaseResult,
        elapsedMin: Number.NaN,
      };

      const eligibility = (isCaseEligibleForSimulation as (c: CaseResult, conf: ConformanceResult) => { eligible: boolean })(
        caseWithNaNDuration,
        canonicalConformanceResult
      );
      expect(eligibility.eligible).toBe(false);
    });
  });

  describe('C15: Invalid intervals (negative process/wait duration and physical overlap) rejected', () => {
    it('rejects case with negative process duration in simulation', () => {
      if (typeof isCaseEligibleForSimulation !== 'function') {
        throw new Error('BLOCKED: isCaseEligibleForSimulation interface is missing from src/intelligence/simulation');
      }

      const invalidProcessCase = structuredClone(canonicalCompletedCaseResult);
      invalidProcessCase.activities[0].processMin = -1;

      const eligibility = (isCaseEligibleForSimulation as (c: CaseResult, conf: ConformanceResult) => { eligible: boolean })(
        invalidProcessCase,
        canonicalConformanceResult
      );
      expect(eligibility.eligible).toBe(false);
    });

    it('rejects case with physical activity overlap in simulation and optimization', () => {
      if (typeof isCaseEligibleForSimulation !== 'function') {
        throw new Error('BLOCKED: isCaseEligibleForSimulation interface is missing from src/intelligence/simulation');
      }

      const overlappingCase = structuredClone(canonicalCompletedCaseResult);
      // Activity A runs from 60000 to 120000. Activity B starts at 90000 (overlapping A).
      overlappingCase.activities[1].startMs = 90000;

      const eligibility = (isCaseEligibleForSimulation as (c: CaseResult, conf: ConformanceResult) => { eligible: boolean })(
        overlappingCase,
        canonicalConformanceResult
      );
      expect(eligibility.eligible).toBe(false);

      // Verify optimization cohort also rejects physical overlap (preserving PR #25 behavior)
      const { cases, inputs } = createCohort(5);
      cases.forEach((c) => {
        c.activities[1].startMs = 90000;
      });
      const optResult = evaluateRouteMetrics('Standard', cases, inputs, canonicalSOP);
      expect(optResult.isEligibleForComparison).toBe(false);
    });
  });

  describe('C16: Unsupported intervention kinds fail explicitly', () => {
    it('throws or returns explicit failure for unsupported intervention kinds (e.g. reduceRework)', () => {
      if (typeof executeSimulation !== 'function') {
        throw new Error('BLOCKED: executeSimulation interface is missing from src/intelligence/simulation');
      }

      const unsupportedRequest = {
        interventions: [{ kind: 'reduceRework', fraction: 1 }],
        filter: {},
      };

      expect(() =>
        (executeSimulation as (cases: unknown[], req: unknown, inputs: unknown[], sop: unknown[], confs: unknown[]) => void)(
          [canonicalCompletedCaseResult],
          unsupportedRequest,
          [canonicalCaseInput],
          canonicalSOP,
          [canonicalConformanceResult]
        )
      ).toThrow();
    });
  });

  describe('C17: Conformance-aware route optimization cohort rejection', () => {
    it('preserves PR #25 physical overlap rejection', () => {
      const { cases, inputs } = createCohort(5);
      expect(evaluateRouteMetrics('Standard', cases, inputs, canonicalSOP).isEligibleForComparison).toBe(true);
      cases.forEach((c) => {
        c.activities[1].startMs = 90000;
      });
      expect(evaluateRouteMetrics('Standard', cases, inputs, canonicalSOP).isEligibleForComparison).toBe(false);
    });

    it.each([
      { verdict: 'review' as const, flag: 'REQUIRED_STEP_GAP' as const },
      { verdict: 'control-gap' as const, flag: 'MISSING_MANDATORY' as const },
    ])('C17 rejects canonical $verdict/$flag cohort in optimization even if cached case flags look safe', ({ verdict, flag }) => {
      const { cases, inputs, conformance } = createCohort(5);
      const nonConforming = conformance.map((c) => ({
        ...c,
        verdict,
        flags: [flag],
      }));

      // Direct complianceGuard confirmation: must be non-conforming
      expect(nonConforming.every((c) => !complianceGuard.isSafeConforming(c))).toBe(true);

      // References PR #28 canonical assertion:
      // evaluateRouteMetrics must consume canonical conformance results and reject the cohort
      const result = Reflect.apply(evaluateRouteMetrics, null, [
        'Standard',
        cases,
        inputs,
        canonicalSOP,
        nonConforming,
      ]);
      expect(result.isEligibleForComparison).toBe(false);
    });
  });
});
