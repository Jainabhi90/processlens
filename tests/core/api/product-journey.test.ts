import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { GET as analytics } from '../../../src/app/api/v1/datasets/[id]/analytics/route';
import { GET as discovery } from '../../../src/app/api/v1/datasets/[id]/process/route';
import { GET as compliance } from '../../../src/app/api/v1/datasets/[id]/compliance/route';
import { datasetService } from '../../../src/server/datasets';
import { getExampleDataset } from '../../../src/server/examples/dataset';
import { EXAMPLE_DATASET_ID } from '../../../src/lib/example';

const context = { params: Promise.resolve({ id: EXAMPLE_DATASET_ID }) };
describe('Analysis journey', () => {
  it('applies cohorts and investigation thresholds to actual analytics', async () => {
    const spy = vi.spyOn(datasetService, 'getDatasetSnapshot').mockImplementation(getExampleDataset);
    try {
      const filtered = await analytics(new NextRequest('http://localhost/api?priority=High&status=Completed&explicitDelayThresholdMin=0'), context);
      const { data } = await filtered.json();
      expect(data.totalCases).toBe(10);
      expect(data.rootCause.totalCasesAnalyzed).toBe(10);
      expect(data.rootCause.delayThresholdMin).toBe(0);
      expect(data.rootCause.delayedCasesCount).toBe(10);
      const empty = await analytics(new NextRequest('http://localhost/api?q=does-not-exist'), context);
      expect((await empty.json()).data.totalCases).toBe(0);
      expect((await analytics(new NextRequest('http://localhost/api?priority='), context)).status).toBe(400);
    } finally { spy.mockRestore(); }
  });
  it('supplies actual measured variant durations and control counts to the overview', async () => {
    const spy = vi.spyOn(datasetService, 'getDatasetSnapshot').mockImplementation(getExampleDataset);
    try {
      const response = await discovery(new NextRequest('http://localhost/api'), context);
      const { data } = await response.json();
      expect(data.mandatoryGaps).toBe(3);
      expect(data.variants.find((v: { completedCaseCount: number }) => v.completedCaseCount === 0).medianElapsedMin).toBeNull();
      expect(data.variants.find((v: { completedCaseCount: number }) => v.completedCaseCount === 27).medianElapsedMin).toBe(145);
      const findings = await compliance(new Request('http://localhost/api'), context);
      expect((await findings.json()).data.conformance.filter((c: { verdict: string }) => c.verdict === 'control-gap')).toHaveLength(3);
    } finally { spy.mockRestore(); }
  });
});
