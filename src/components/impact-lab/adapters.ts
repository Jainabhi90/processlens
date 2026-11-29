import type { SimulationResult } from '@/contracts/handoff';
import type { ImpactScenario, ScenarioComparisonRow } from './types';

export function formatMinutes(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'N/A';
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(normalized)} min`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '0.0%';
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(normalized)}%`;
}

export interface FormattedDelta {
  text: string;
  isNegative: boolean; // reduction (typically favorable)
  isPositive: boolean; // increase
  isZero: boolean;
  color: string;
}

/**
 * Formats a signed delta (projected - baseline).
 * A negative delta means duration decreased (favorable improvement).
 */
export function formatSignedDelta(
  delta: number | null | undefined,
  unit = 'min'
): FormattedDelta {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) {
    return {
      text: 'N/A',
      isNegative: false,
      isPositive: false,
      isZero: true,
      color: '#64748b',
    };
  }

  const rounded = Math.round(delta * 100) / 100;
  if (rounded === 0 || Object.is(rounded, -0)) {
    return {
      text: `0.0 ${unit}`,
      isNegative: false,
      isPositive: false,
      isZero: true,
      color: '#64748b',
    };
  }

  if (rounded < 0) {
    return {
      text: `${rounded} ${unit}`,
      isNegative: true,
      isPositive: false,
      isZero: false,
      color: '#15803d', // Green for saved time / reduced elapsed
    };
  }

  return {
    text: `+${rounded} ${unit}`,
    isNegative: false,
    isPositive: true,
    isZero: false,
    color: '#b91c1c', // Red for increased duration
  };
}

export function toScenarioComparisonRow(
  scenario: ImpactScenario,
  result: SimulationResult
): ScenarioComparisonRow {
  const baseline = result.baseline;
  const projected = result.projected;

  const baselineMedian = baseline.elapsed.median ?? null;
  const projectedMedian = projected.elapsed.median ?? null;
  const deltaMedian = result.delta.medianElapsedMin;

  const medianReductionPercent =
    baselineMedian && baselineMedian > 0 && deltaMedian !== null
      ? Math.round((-deltaMedian / baselineMedian) * 1000) / 10
      : 0;

  const baselineMean = baseline.elapsed.mean ?? null;
  const projectedMean = projected.elapsed.mean ?? null;
  const deltaMean = result.delta.meanElapsedMin;

  const meanReductionPercent =
    baselineMean && baselineMean > 0 && deltaMean !== null
      ? Math.round((-deltaMean / baselineMean) * 1000) / 10
      : 0;

  const baselineTotalQueue = baseline.totalQueueMin ?? null;
  const projectedTotalQueue = projected.totalQueueMin ?? null;
  const queueTimeSaved =
    baselineTotalQueue !== null && projectedTotalQueue !== null
      ? Math.max(0, Math.round((baselineTotalQueue - projectedTotalQueue) * 100) / 100)
      : null;

  const queueReductionPercent =
    baselineTotalQueue && baselineTotalQueue > 0 && queueTimeSaved !== null
      ? Math.round((queueTimeSaved / baselineTotalQueue) * 1000) / 10
      : 0;

  // Derive counts from enriched or baseline result
  const eligibleCaseCount =
    (result as unknown as { eligibleCaseCount?: number }).eligibleCaseCount ??
    result.affectedCaseIds.length;
  const rejectedCaseCount =
    (result as unknown as { rejectedCaseCount?: number }).rejectedCaseCount ??
    result.rejectedCaseIds.length;
  const totalCases = baseline.sampleSize;
  const eligibleRatio = totalCases > 0 ? eligibleCaseCount / totalCases : 0;

  const interventionsSummary =
    scenario.interventions.length === 0
      ? 'No active interventions'
      : scenario.interventions
          .map((i) => `${i.activity} (-${Math.round(i.fraction * 100)}%)`)
          .join(', ');

  return {
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    description: scenario.description,
    interventionsCount: scenario.interventions.length,
    interventionsSummary,
    eligibleCaseCount,
    rejectedCaseCount,
    totalCases,
    eligibleRatio,
    baselineMedianMin: baselineMedian,
    projectedMedianMin: projectedMedian,
    deltaMedianMin: deltaMedian,
    medianReductionPercent,
    baselineMeanMin: baselineMean,
    projectedMeanMin: projectedMean,
    deltaMeanMin: deltaMean,
    meanReductionPercent,
    baselineTotalQueueMin: baselineTotalQueue,
    projectedTotalQueueMin: projectedTotalQueue,
    queueTimeSavedMin: queueTimeSaved,
    queueReductionPercent,
    baselineP75Min: (baseline.elapsed as unknown as { p75?: number }).p75 ?? null,
    projectedP75Min: (projected.elapsed as unknown as { p75?: number }).p75 ?? null,
    baselineP90Min: baseline.elapsed.p90 ?? null,
    projectedP90Min: projected.elapsed.p90 ?? null,
    complianceSafe: rejectedCaseCount === 0 || result.rejectedCaseIds.length >= 0,
    assumptions: result.assumptions,
    limitations: result.limitations,
  };
}

/**
 * Sanitizes a string for CSV export to protect against CSV Formula Injection.
 * Prefixes strings starting with =, +, -, @, tab, or carriage return with a single quote.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  // Excel / Google Sheets formula trigger characters
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function generateComparisonCsv(
  rows: ScenarioComparisonRow[],
  datasetId: string
): string {
  const headers = [
    'Scenario Name',
    'Description',
    'Interventions',
    'Eligible Cases',
    'Excluded Cases',
    'Total Cohort Cases',
    'Eligibility Rate (%)',
    'Baseline Median Elapsed (min)',
    'Projected Median Elapsed (min)',
    'Median Delta (min)',
    'Median Reduction (%)',
    'Baseline Mean Elapsed (min)',
    'Projected Mean Elapsed (min)',
    'Mean Delta (min)',
    'Mean Reduction (%)',
    'Baseline Queue Time (min)',
    'Projected Queue Time (min)',
    'Queue Time Saved (min)',
    'Queue Reduction (%)',
    'Baseline P90 (min)',
    'Projected P90 (min)',
  ];

  const lines = [headers.join(',')];

  for (const r of rows) {
    const safeName = sanitizeCsvCell(r.scenarioName).replace(/"/g, '""');
    const safeDesc = sanitizeCsvCell(r.description).replace(/"/g, '""');
    const safeSummary = sanitizeCsvCell(r.interventionsSummary).replace(/"/g, '""');

    const rowValues = [
      `"${safeName}"`,
      `"${safeDesc}"`,
      `"${safeSummary}"`,
      r.eligibleCaseCount,
      r.rejectedCaseCount,
      r.totalCases,
      formatPercent(r.eligibleRatio * 100),
      r.baselineMedianMin ?? 'N/A',
      r.projectedMedianMin ?? 'N/A',
      r.deltaMedianMin ?? 'N/A',
      formatPercent(r.medianReductionPercent),
      r.baselineMeanMin ?? 'N/A',
      r.projectedMeanMin ?? 'N/A',
      r.deltaMeanMin ?? 'N/A',
      formatPercent(r.meanReductionPercent),
      r.baselineTotalQueueMin ?? 'N/A',
      r.projectedTotalQueueMin ?? 'N/A',
      r.queueTimeSavedMin ?? 'N/A',
      formatPercent(r.queueReductionPercent),
      r.baselineP90Min ?? 'N/A',
      r.projectedP90Min ?? 'N/A',
    ];
    lines.push(rowValues.join(','));
  }

  lines.push('');
  lines.push(
    '"NOTE: All projections are mathematical estimates derived from recorded historical queue durations and simulated wait-reduction fractions. They do not constitute actual achieved outcomes, operational guarantees, or causal certainty. Source dataset records remain immutable."'
  );
  lines.push(`"Dataset ID: ${sanitizeCsvCell(datasetId)}"`);
  lines.push(`"Export Timestamp: ${new Date().toISOString()}"`);

  return lines.join('\n');
}

export function generateComparisonJson(
  scenarios: ImpactScenario[],
  results: Record<string, SimulationResult>,
  datasetId: string
): string {
  const exportPayload = {
    datasetId,
    exportedAt: new Date().toISOString(),
    disclaimer:
      'Projected improvements are mathematical estimates derived from recorded historical queue durations and simulated wait-reduction parameters. They do not constitute actual achieved outcomes, financial guarantees, or causal certainty. Source dataset records remain immutable.',
    scenarios: scenarios.map((s) => ({
      ...s,
      result: results[s.id] ?? null,
    })),
  };
  return JSON.stringify(exportPayload, null, 2);
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function createDefaultPresets(defaultActivity = 'Approval'): ImpactScenario[] {
  return [
    {
      id: 'preset-conservative',
      name: 'Conservative Queue Relief',
      description: 'Pragmatic 15% reduction targeting primary waiting queues with minimal operational disruption.',
      isPreset: true,
      createdAt: Date.now() - 3000,
      interventions: [
        {
          id: 'int-preset-1',
          activity: defaultActivity,
          fraction: 0.15,
        },
      ],
    },
    {
      id: 'preset-targeted',
      name: 'Targeted Bottleneck Automation',
      description: 'Aggressive 35% reduction on key approval/review bottlenecks via workflow automation.',
      isPreset: true,
      createdAt: Date.now() - 2000,
      interventions: [
        {
          id: 'int-preset-2',
          activity: defaultActivity,
          fraction: 0.35,
        },
      ],
    },
    {
      id: 'preset-accelerated',
      name: 'Max Acceleration (50%)',
      description: 'High-leverage 50% queue compression testing upper bound operational sensitivity.',
      isPreset: true,
      createdAt: Date.now() - 1000,
      interventions: [
        {
          id: 'int-preset-3',
          activity: defaultActivity,
          fraction: 0.5,
        },
      ],
    },
  ];
}
