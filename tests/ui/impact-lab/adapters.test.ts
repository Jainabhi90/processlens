import { describe, expect, it } from 'vitest';
import {
  formatMinutes,
  formatPercent,
  formatSignedDelta,
  toScenarioComparisonRow,
  generateComparisonCsv,
  generateComparisonJson,
  createDefaultPresets,
  sanitizeCsvCell,
} from '@/components/impact-lab/adapters';
import type { SimulationResult } from '@/contracts/handoff';
import type { ImpactScenario } from '@/components/impact-lab/types';

describe('Impact Lab Adapters & Utilities', () => {
  describe('formatMinutes', () => {
    it('formats numbers with one decimal place and min suffix', () => {
      expect(formatMinutes(45.26)).toBe('45.3 min');
      expect(formatMinutes(0)).toBe('0.0 min');
      expect(formatMinutes(-0)).toBe('0.0 min');
    });

    it('returns N/A for null, undefined, or non-finite values', () => {
      expect(formatMinutes(null)).toBe('N/A');
      expect(formatMinutes(undefined)).toBe('N/A');
      expect(formatMinutes(Number.NaN)).toBe('N/A');
      expect(formatMinutes(Infinity)).toBe('N/A');
    });
  });

  describe('formatPercent', () => {
    it('formats percentages with one decimal place and % suffix', () => {
      expect(formatPercent(25.46)).toBe('25.5%');
      expect(formatPercent(0)).toBe('0.0%');
    });

    it('handles null, undefined, and non-finite values safely', () => {
      expect(formatPercent(null)).toBe('0.0%');
      expect(formatPercent(undefined)).toBe('0.0%');
    });
  });

  describe('formatSignedDelta', () => {
    it('formats negative delta (duration reduction) with minus sign and green color', () => {
      const res = formatSignedDelta(-15.4);
      expect(res.text).toBe('-15.4 min');
      expect(res.isNegative).toBe(true);
      expect(res.isPositive).toBe(false);
      expect(res.isZero).toBe(false);
      expect(res.color).toBe('#15803d');
    });

    it('formats positive delta (duration increase) with plus sign and red color', () => {
      const res = formatSignedDelta(8.2);
      expect(res.text).toBe('+8.2 min');
      expect(res.isNegative).toBe(false);
      expect(res.isPositive).toBe(true);
      expect(res.isZero).toBe(false);
      expect(res.color).toBe('#b91c1c');
    });

    it('formats zero delta cleanly', () => {
      const res = formatSignedDelta(0);
      expect(res.text).toBe('0.0 min');
      expect(res.isZero).toBe(true);
    });

    it('returns N/A for invalid numbers', () => {
      const res = formatSignedDelta(null);
      expect(res.text).toBe('N/A');
      expect(res.isZero).toBe(true);
    });
  });

  describe('toScenarioComparisonRow', () => {
    const mockScenario: ImpactScenario = {
      id: 'sc-1',
      name: 'Approval Compression',
      description: 'Compressing approval queues',
      createdAt: 1000,
      interventions: [
        { id: 'i-1', activity: 'Approval', fraction: 0.3 },
      ],
    };

    const mockResult: SimulationResult = {
      baseline: {
        sampleSize: 100,
        elapsed: {
          count: 100,
          mean: 120,
          median: 100,
          p90: 180,
          max: 250,
          sum: 12000,
          excludedCount: 0,
        },
        totalQueueMin: 500,
      },
      projected: {
        sampleSize: 100,
        elapsed: {
          count: 100,
          mean: 105,
          median: 85,
          p90: 160,
          max: 230,
          sum: 10500,
          excludedCount: 0,
        },
        totalQueueMin: 350,
      },
      affectedCaseIds: ['C-1', 'C-2', 'C-3'],
      rejectedCaseIds: ['C-99'],
      assumptions: ['Standard queue reduction'],
      limitations: ['Worker capacity unmodeled'],
      delta: {
        medianElapsedMin: -15,
        meanElapsedMin: -15,
        queueMin: -150,
      },
    };

    it('computes correct signed deltas, percentages, and summaries', () => {
      const row = toScenarioComparisonRow(mockScenario, mockResult);

      expect(row.scenarioId).toBe('sc-1');
      expect(row.scenarioName).toBe('Approval Compression');
      expect(row.interventionsSummary).toBe('Approval (-30%)');
      expect(row.baselineMedianMin).toBe(100);
      expect(row.projectedMedianMin).toBe(85);
      expect(row.deltaMedianMin).toBe(-15);
      expect(row.medianReductionPercent).toBe(15); // (15 / 100) * 100%

      expect(row.baselineTotalQueueMin).toBe(500);
      expect(row.projectedTotalQueueMin).toBe(350);
      expect(row.queueTimeSavedMin).toBe(150);
      expect(row.queueReductionPercent).toBe(30); // (150 / 500) * 100%

      expect(row.totalCases).toBe(100);
      expect(row.complianceSafe).toBe(true);
    });
  });

  describe('generateComparisonCsv and generateComparisonJson', () => {
    const mockRow = {
      scenarioId: 'sc-1',
      scenarioName: 'Test Scenario',
      description: 'Hypothesis test',
      interventionsCount: 1,
      interventionsSummary: 'Approval (-20%)',
      eligibleCaseCount: 95,
      rejectedCaseCount: 5,
      totalCases: 100,
      eligibleRatio: 0.95,
      baselineMedianMin: 100,
      projectedMedianMin: 80,
      deltaMedianMin: -20,
      medianReductionPercent: 20,
      baselineMeanMin: 110,
      projectedMeanMin: 92,
      deltaMeanMin: -18,
      meanReductionPercent: 16.4,
      baselineTotalQueueMin: 400,
      projectedTotalQueueMin: 320,
      queueTimeSavedMin: 80,
      queueReductionPercent: 20,
      baselineP75Min: 140,
      projectedP75Min: 120,
      baselineP90Min: 180,
      projectedP90Min: 160,
      complianceSafe: true,
      assumptions: ['Assumption 1'],
      limitations: ['Limitation 1'],
    };

    it('generates well-formed CSV with headers, values, and estimate disclaimer', () => {
      const csv = generateComparisonCsv([mockRow], 'ds-test-123');
      expect(csv).toContain('Scenario Name,Description,Interventions');
      expect(csv).toContain('"Test Scenario"');
      expect(csv).toContain('Approval (-20%)');
      expect(csv).toContain('NOTE: All projections are mathematical estimates');
      expect(csv).toContain('Dataset ID: ds-test-123');
    });

    it('sanitizes formula-injection attempts in CSV export', () => {
      expect(sanitizeCsvCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
      expect(sanitizeCsvCell('+cmd|')).toBe("'+cmd|");
      expect(sanitizeCsvCell('-123')).toBe("'-123");
      expect(sanitizeCsvCell('@alert')).toBe("'@alert");
      expect(sanitizeCsvCell('Normal Text')).toBe('Normal Text');

      const injectionRow = {
        ...mockRow,
        scenarioName: '=cmd|"/c calc"!A1',
        description: '+12345',
      };
      const csv = generateComparisonCsv([injectionRow], 'ds-test-123');
      expect(csv).toContain('"\'=cmd|""/c calc""!A1"');
      expect(csv).toContain('"\' +12345"'.replace(' ', ''));
    });

    it('generates valid JSON export with metadata and scenarios', () => {
      const scenario: ImpactScenario = {
        id: 'sc-1',
        name: 'Test Scenario',
        description: 'Testing',
        createdAt: 1000,
        interventions: [{ id: 'i-1', activity: 'Approval', fraction: 0.2 }],
      };

      const mockResult: SimulationResult = {
        baseline: {
          sampleSize: 100,
          elapsed: { count: 100, mean: 100, median: 90, p90: 150, max: 200, sum: 10000, excludedCount: 0 },
          totalQueueMin: 400,
        },
        projected: {
          sampleSize: 100,
          elapsed: { count: 100, mean: 85, median: 75, p90: 130, max: 180, sum: 8500, excludedCount: 0 },
          totalQueueMin: 300,
        },
        affectedCaseIds: ['C-1'],
        rejectedCaseIds: [],
        assumptions: [],
        limitations: [],
        delta: { medianElapsedMin: -15, meanElapsedMin: -15, queueMin: -100 },
      };

      const jsonStr = generateComparisonJson([scenario], { 'sc-1': mockResult }, 'ds-test-123');
      const parsed = JSON.parse(jsonStr) as { datasetId: string; disclaimer: string; scenarios: unknown[] };

      expect(parsed.datasetId).toBe('ds-test-123');
      expect(parsed.disclaimer).toContain('mathematical estimates');
      expect(parsed.scenarios).toHaveLength(1);
    });
  });

  describe('createDefaultPresets', () => {
    it('generates standard presets targeting the requested activity', () => {
      const presets = createDefaultPresets('Finance Review');
      expect(presets).toHaveLength(3);
      expect(presets[0].name).toBe('Conservative Queue Relief');
      expect(presets[0].interventions[0].activity).toBe('Finance Review');
      expect(presets[0].interventions[0].fraction).toBe(0.15);
      expect(presets[1].name).toBe('Targeted Bottleneck Automation');
      expect(presets[1].interventions[0].fraction).toBe(0.35);
      expect(presets[2].name).toBe('Max Acceleration (50%)');
      expect(presets[2].interventions[0].fraction).toBe(0.5);
    });
  });
});
