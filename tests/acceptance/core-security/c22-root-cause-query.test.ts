import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { createDatabase, DatabaseSync, setDatabase } from '../../../src/server/database';
import { defaultDatasetService } from '../../../src/server/datasets';
import { parseQuery } from '../../../src/server/http';
import { investigateRootCauses } from '../../../src/intelligence/root-cause';
import type { CaseInput, CaseResult, Event, SOPStep } from '../../../src/contracts';

// Schema for root cause query parameters as required by C22 / Master PRD
export const rootCauseQuerySchema = z
  .object({
    minSampleSize: z
      .string()
      .regex(/^[1-9]\d*$/, 'minSampleSize must be a positive integer')
      .transform(Number)
      .optional(),
    delayThresholdPercentile: z
      .string()
      .regex(/^(?:100(?:\.0+)?|\d{1,2}(?:\.\d+)?)$/, 'delayThresholdPercentile must be between 0 and 100')
      .transform(Number)
      .refine((v) => v >= 0 && v <= 100, 'delayThresholdPercentile must be between 0 and 100')
      .optional(),
    explicitDelayThresholdMin: z
      .string()
      .regex(/^\d+(?:\.\d+)?$/, 'explicitDelayThresholdMin must be non-negative')
      .transform(Number)
      .refine((v) => v >= 0, 'explicitDelayThresholdMin must be non-negative')
      .optional(),
    significanceLevel: z
      .string()
      .regex(/^0?\.\d+$/, 'significanceLevel must be between 0 and 1')
      .transform(Number)
      .refine((v) => v > 0 && v < 1, 'significanceLevel must be between 0 and 1')
      .optional(),
    status: z.string().optional(),
    priority: z.string().optional(),
    complexity: z.string().optional(),
    site: z.string().optional(),
    channel: z.string().optional(),
    variant: z.string().optional(),
    q: z.string().optional(),
  })
  .strict();

describe('C22 Acceptance: Root-cause query validation & statistical boundaries', () => {
  let db: DatabaseSync;
  let datasetId: string;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    setDatabase(db);

    const fileBuffer = readFileSync('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');
    const importResult = await defaultDatasetService.importWorkbook(fileBuffer, {
      scenario: 'procurement',
      name: 'P2P C22 Acceptance Dataset',
    });
    datasetId = importResult.datasetId!;
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  describe('C22 Query Validation Acceptance (parseQuery boundary)', () => {
    it.each([
      'minSampleSize=bad',
      'minSampleSize=0',
      'minSampleSize=-5',
      'minSampleSize=1.5',
      'delayThresholdPercentile=-10',
      'delayThresholdPercentile=105',
      'significanceLevel=-0.05',
      'significanceLevel=1.5',
      'explicitDelayThresholdMin=-1',
    ])('rejects invalid numerical parameter: %s', (query) => {
      const params = new URLSearchParams(query);
      expect(() => parseQuery(params, rootCauseQuerySchema)).toThrow();
    });

    it.each([
      'minSampleSize=5&minSampleSize=10',
      'delayThresholdPercentile=75&delayThresholdPercentile=90',
      'status=Completed&status=In%20progress',
      'minSampleSize=5&unexpectedParam=val',
    ])('rejects repeated or unsupported query parameter: %s', (query) => {
      const params = new URLSearchParams(query);
      expect(() => parseQuery(params, rootCauseQuerySchema)).toThrow();
    });

    it('accepts valid boundary parameters without alteration', () => {
      const validQuery =
        'minSampleSize=10&delayThresholdPercentile=85&explicitDelayThresholdMin=30&significanceLevel=0.05&site=Bangalore';
      const parsed = parseQuery(new URLSearchParams(validQuery), rootCauseQuerySchema);
      expect(parsed).toEqual({
        minSampleSize: 10,
        delayThresholdPercentile: 85,
        explicitDelayThresholdMin: 30,
        significanceLevel: 0.05,
        site: 'Bangalore',
      });
    });
  });

  describe('C22 Statistical Engine Verification (Full Cohort 125 & Absent-Case 0 Positives)', () => {
    it('executes root-cause investigation on full 125-case cohort and preserves non-negative sample sizes', async () => {
      const data = (await defaultDatasetService.getDatasetSnapshot(datasetId))!;
      expect(data.snapshot.cases.length).toBe(125);

      const summary = investigateRootCauses(
        data.snapshot.cases as CaseResult[],
        data.dataset.cases as CaseInput[],
        data.dataset.events as Event[],
        data.dataset.sop as SOPStep[],
        { minSampleSize: 5, delayThresholdPercentile: 75 }
      );

      expect(summary.totalCasesAnalyzed).toBe(125);
      expect(summary.delayedCasesCount).toBeGreaterThan(0);
      expect(summary.baselineCasesCount).toBeGreaterThan(0);
      expect(summary.delayedCasesCount + summary.baselineCasesCount).toBeLessThanOrEqual(125);

      // Verify hypotheses preserve valid statistical metrics
      for (const hypothesis of summary.hypotheses) {
        expect(hypothesis.supportingStatistics.delayedSampleSize).toBeGreaterThanOrEqual(0);
        expect(hypothesis.supportingStatistics.baselineSampleSize).toBeGreaterThanOrEqual(0);
        if (hypothesis.supportingStatistics.pValue !== null) {
          expect(Number.isFinite(hypothesis.supportingStatistics.pValue)).toBe(true);
        }
      }
    });

    it('handles empty cohort (0 cases) without division by zero or NaN propagation', async () => {
      const data = (await defaultDatasetService.getDatasetSnapshot(datasetId))!;
      const summary = investigateRootCauses(
        [],
        data.dataset.cases as CaseInput[],
        data.dataset.events as Event[],
        data.dataset.sop as SOPStep[],
        { minSampleSize: 5 }
      );

      expect(summary.totalCasesAnalyzed).toBe(0);
      expect(summary.delayedCasesCount).toBe(0);
      expect(summary.baselineCasesCount).toBe(0);
      expect(summary.hypotheses.length).toBe(0);
      expect(summary.insufficientEvidenceCount).toBe(0);
    });
  });
});
