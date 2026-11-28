import type { SupportingStatistics } from './types';

/**
 * Filter and validate numeric values:
 * - Preserves 0 as a valid measured number
 * - Excludes null, undefined, negative numbers (< 0), NaN, Infinity, -Infinity
 */
export function cleanDurations(raw: (number | null | undefined)[]): number[] {
  const result: number[] = [];
  for (const val of raw) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      result.push(val);
    }
  }
  return result;
}

export function calculateMean(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / values.length;
  return Number.isFinite(mean) ? Math.round(mean * 1000) / 1000 : null;
}

export function calculateMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return Math.round(sorted[mid] * 1000) / 1000;
  }
  const median = (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(median * 1000) / 1000;
}

export function calculateVariance(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  const sumSquares = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0);
  return sumSquares / (values.length - 1);
}

export function calculateStdDev(values: number[]): number {
  const mean = calculateMean(values);
  if (mean === null || values.length < 2) return 0;
  return Math.sqrt(calculateVariance(values, mean));
}

/**
 * Abramowitz and Stegun approximation for standard normal cumulative distribution function (CDF).
 * Error < 7.5e-8.
 */
export function standardNormalCdf(x: number): number {
  const b1 = 0.319381530;
  const b2 = -0.356563782;
  const b3 = 1.781477937;
  const b4 = -1.821255978;
  const b5 = 1.330274429;
  const p = 0.2316419;
  const c = 0.3989422804014337; // 1 / sqrt(2 * PI)

  if (x >= 0) {
    const t = 1.0 / (1.0 + p * x);
    const poly = ((((b5 * t + b4) * t + b3) * t + b2) * t + b1) * t;
    return 1.0 - c * Math.exp(-0.5 * x * x) * poly;
  } else {
    const t = 1.0 / (1.0 - p * x);
    const poly = ((((b5 * t + b4) * t + b3) * t + b2) * t + b1) * t;
    return c * Math.exp(-0.5 * x * x) * poly;
  }
}

/**
 * Welch's two-sample t-test for unequal variances.
 * Returns { t, df, pValue }.
 */
export function welchTTest(
  sampleA: number[],
  sampleB: number[]
): { t: number | null; df: number | null; pValue: number | null } {
  if (sampleA.length < 2 || sampleB.length < 2) {
    return { t: null, df: null, pValue: null };
  }

  const meanA = calculateMean(sampleA);
  const meanB = calculateMean(sampleB);
  if (meanA === null || meanB === null) {
    return { t: null, df: null, pValue: null };
  }

  const varA = calculateVariance(sampleA, meanA);
  const varB = calculateVariance(sampleB, meanB);
  const nA = sampleA.length;
  const nB = sampleB.length;

  const seSquared = varA / nA + varB / nB;
  if (seSquared === 0) {
    // Both samples have 0 variance
    if (meanA === meanB) {
      return { t: 0, df: nA + nB - 2, pValue: 1.0 };
    }
    return { t: meanA > meanB ? 999 : -999, df: nA + nB - 2, pValue: 0.0 };
  }

  const se = Math.sqrt(seSquared);
  const t = (meanA - meanB) / se;

  // Welch-Satterthwaite equation for degrees of freedom
  const numerator = Math.pow(seSquared, 2);
  const denomA = Math.pow(varA / nA, 2) / (nA - 1);
  const denomB = Math.pow(varB / nB, 2) / (nB - 1);
  const df = (denomA + denomB) > 0 ? numerator / (denomA + denomB) : nA + nB - 2;

  const absT = Math.abs(t);
  let pValue: number;
  if (df >= 30) {
    pValue = 2 * (1 - standardNormalCdf(absT));
  } else {
    const zApprox = absT * (1 - 1 / (4 * Math.max(1, df)));
    pValue = 2 * (1 - standardNormalCdf(zApprox));
  }

  pValue = Math.max(0, Math.min(1, Math.round(pValue * 10000) / 10000));

  return {
    t: Math.round(t * 1000) / 1000,
    df: Math.round(df * 10) / 10,
    pValue,
  };
}

/**
 * Calculates Cohen's d effect size for two independent samples.
 */
export function calculateCohensD(sampleA: number[], sampleB: number[]): number | null {
  if (sampleA.length < 2 || sampleB.length < 2) return null;
  const meanA = calculateMean(sampleA);
  const meanB = calculateMean(sampleB);
  if (meanA === null || meanB === null) return null;

  const nA = sampleA.length;
  const nB = sampleB.length;
  const varA = calculateVariance(sampleA, meanA);
  const varB = calculateVariance(sampleB, meanB);

  const pooledVar = ((nA - 1) * varA + (nB - 1) * varB) / (nA + nB - 2);
  if (pooledVar <= 0) return 0;

  const d = (meanA - meanB) / Math.sqrt(pooledVar);
  return Number.isFinite(d) ? Math.round(d * 1000) / 1000 : null;
}

/**
 * Two-proportion z-test comparing two independent proportions.
 */
export function twoProportionZTest(
  successA: number,
  totalA: number,
  successB: number,
  totalB: number
): { z: number | null; pValue: number | null; diff: number } {
  if (totalA <= 0 || totalB <= 0) {
    return { z: null, pValue: null, diff: 0 };
  }

  const pA = successA / totalA;
  const pB = successB / totalB;
  const diff = Math.round((pA - pB) * 1000) / 1000;

  const pooledP = (successA + successB) / (totalA + totalB);
  if (pooledP <= 0 || pooledP >= 1) {
    return { z: 0, pValue: 1.0, diff };
  }

  const se = Math.sqrt(pooledP * (1 - pooledP) * (1 / totalA + 1 / totalB));
  if (se === 0) return { z: 0, pValue: 1.0, diff };

  const z = (pA - pB) / se;
  const pValue = 2 * (1 - standardNormalCdf(Math.abs(z)));

  return {
    z: Math.round(z * 1000) / 1000,
    pValue: Math.round(Math.max(0, Math.min(1, pValue)) * 10000) / 10000,
    diff,
  };
}

/**
 * Comprehensive cohort timing comparison that strictly enforces:
 * - Minimum sample-size rule
 * - Null and unknown preservation
 * - Welchs t-test and effect size
 * - Non-causal statistical outputs
 */
export function compareCohortMetrics(
  metricName: string,
  rawDelayed: (number | null | undefined)[],
  rawBaseline: (number | null | undefined)[],
  minSampleSize: number = 5
): SupportingStatistics {
  const delayed = cleanDurations(rawDelayed);
  const baseline = cleanDurations(rawBaseline);

  const nDelayed = delayed.length;
  const nBaseline = baseline.length;

  const hasSufficientEvidence = nDelayed >= minSampleSize && nBaseline >= minSampleSize;

  const delayedMean = calculateMean(delayed);
  const baselineMean = calculateMean(baseline);
  const delayedMedian = calculateMedian(delayed);
  const baselineMedian = calculateMedian(baseline);

  let differenceMean: number | null = null;
  let ratioMean: number | null = null;

  if (delayedMean !== null && baselineMean !== null) {
    differenceMean = Math.round((delayedMean - baselineMean) * 1000) / 1000;
    if (baselineMean > 0) {
      ratioMean = Math.round((delayedMean / baselineMean) * 1000) / 1000;
    }
  }

  let pValue: number | null = null;
  let effectSize: number | null = null;

  if (nDelayed >= 2 && nBaseline >= 2) {
    const test = welchTTest(delayed, baseline);
    pValue = test.pValue;
    effectSize = calculateCohensD(delayed, baseline);
  }

  return {
    metricName,
    delayedCohortMean: delayedMean,
    baselineCohortMean: baselineMean,
    delayedCohortMedian: delayedMedian,
    baselineCohortMedian: baselineMedian,
    differenceMean,
    ratioMean,
    delayedSampleSize: nDelayed,
    baselineSampleSize: nBaseline,
    minSampleSizeRequired: minSampleSize,
    hasSufficientEvidence,
    pValue,
    effectSize,
  };
}
