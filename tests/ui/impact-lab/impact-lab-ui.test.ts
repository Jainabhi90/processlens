import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ImpactLabPage from '@/app/(workspace)/impact-lab/page';
import * as DatasetContextModule from '@/components/workspace/navigation/DatasetContext';
import { BaselineProjectedDashboard } from '@/components/impact-lab/BaselineProjectedDashboard';
import { SideBySideComparison } from '@/components/impact-lab/SideBySideComparison';
import { CaseBreakdownTable } from '@/components/impact-lab/CaseBreakdownTable';
import { ImpactVisualCharts } from '@/components/impact-lab/ImpactVisualCharts';
import type { SimulationResult } from '@/contracts/handoff';
import type { ImpactScenario } from '@/components/impact-lab/types';

describe('Improvement Impact Lab UI Tests', () => {
  const mockScenario: ImpactScenario = {
    id: 'sc-test-1',
    name: 'Approval Fast-Track',
    description: 'Compressing approval queues by 30%',
    createdAt: 1000,
    interventions: [
      { id: 'int-1', activity: 'Approval', fraction: 0.3 },
    ],
  };

  const mockResult: SimulationResult = {
    baseline: {
      sampleSize: 125,
      elapsed: {
        count: 125,
        mean: 142.5,
        median: 118.0,
        p90: 215.0,
        max: 320.0,
        sum: 17812.5,
        excludedCount: 0,
      },
      totalQueueMin: 680.0,
    },
    projected: {
      sampleSize: 125,
      elapsed: {
        count: 125,
        mean: 124.0,
        median: 101.5,
        p90: 190.0,
        max: 295.0,
        sum: 15500.0,
        excludedCount: 0,
      },
      totalQueueMin: 476.0,
    },
    affectedCaseIds: ['C-101', 'C-102', 'C-103'],
    rejectedCaseIds: ['C-999'],
    assumptions: [
      'Mathematical queue reduction applied per eligible activity instance.',
      'Source case data remains strictly immutable.',
    ],
    limitations: [
      'Queue reduction is purely mathematical sensitivity analysis.',
    ],
    delta: {
      medianElapsedMin: -16.5,
      meanElapsedMin: -18.5,
      queueMin: -204.0,
    },
  };

  describe('ImpactLabPage gating', () => {
    it('renders DatasetGate when workspace is unavailable or not ready', () => {
      vi.spyOn(DatasetContextModule, 'useOptionalWorkspaceDataset').mockReturnValue({
        activeDatasetId: null,
        activeDataset: null,
        status: 'empty',
        options: [],
        selectedCaseId: null,
        selectDataset: vi.fn(),
        selectCase: vi.fn(),
        clearCaseSelection: vi.fn(),
        refreshDatasets: vi.fn().mockResolvedValue(undefined),
      });

      const html = renderToStaticMarkup(createElement(ImpactLabPage));
      expect(html).toContain('Improvement Impact Lab');
      expect(html).toContain('Simulate what-if process interventions');
    });

    it('renders ImpactLabWorkspace when active dataset is loaded and ready', () => {
      vi.spyOn(DatasetContextModule, 'useOptionalWorkspaceDataset').mockReturnValue({
        activeDatasetId: 'ds-p2p',
        activeDataset: { datasetId: 'ds-p2p', name: 'Procure to Pay', scenario: 'procurement' },
        status: 'ready',
        options: [{ datasetId: 'ds-p2p', name: 'Procure to Pay', scenario: 'procurement' }],
        selectedCaseId: null,
        selectDataset: vi.fn(),
        selectCase: vi.fn(),
        clearCaseSelection: vi.fn(),
        refreshDatasets: vi.fn().mockResolvedValue(undefined),
      });

      const html = renderToStaticMarkup(createElement(ImpactLabPage));
      expect(html).toContain('Improvement Impact Lab');
      expect(html).toContain('Dataset: Procure to Pay');
      expect(html).toContain('Dashboard &amp; Intervention Builder');
      expect(html).toContain('Side-by-Side Scenario Comparison');
      expect(html).toContain('Case Eligibility &amp; Compliance Guard');
    });
  });

  describe('BaselineProjectedDashboard', () => {
    it('renders baseline vs projected metrics, signed delta, and estimate disclaimer', () => {
      const html = renderToStaticMarkup(
        createElement(BaselineProjectedDashboard, {
          scenario: mockScenario,
          result: mockResult,
          datasetLabel: 'Procure to Pay',
        })
      );

      // Estimate disclaimer
      expect(html).toContain('Decision-Support Estimate Notice');
      expect(html).toContain('Mathematical Projection');
      expect(html).toContain('Source dataset events and underlying system records remain completely immutable');

      // Median & Mean
      expect(html).toContain('Median Elapsed Time');
      expect(html).toContain('101.5 min');
      expect(html).toContain('from 118.0 min');
      expect(html).toContain('-16.5 min');

      expect(html).toContain('Mean Elapsed Time');
      expect(html).toContain('124.0 min');
      expect(html).toContain('from 142.5 min');
      expect(html).toContain('-18.5 min');

      // Queue time saved
      expect(html).toContain('Projected Queue Relief');
      expect(html).toContain('204.0 min');
      expect(html).toContain('saved');

      // Percentiles
      expect(html).toContain('P90 Duration (Delay Threshold)');
      expect(html).toContain('215.0 min');
      expect(html).toContain('190.0 min');
    });
  });

  describe('SideBySideComparison', () => {
    it('renders multi-scenario comparison matrix and download buttons', () => {
      const html = renderToStaticMarkup(
        createElement(SideBySideComparison, {
          scenarios: [mockScenario],
          results: { [mockScenario.id]: mockResult },
          datasetId: 'ds-p2p',
          activeScenarioId: mockScenario.id,
          onSelectScenario: vi.fn(),
        })
      );

      expect(html).toContain('Side-by-Side Scenario Comparison');
      expect(html).toContain('Download CSV Summary');
      expect(html).toContain('Download JSON');
      expect(html).toContain('Baseline (Measured)');
      expect(html).toContain('Approval Fast-Track');
      expect(html).toContain('Active Scenario');
      expect(html).toContain('Approval (-30%)');
      expect(html).toContain('101.5 min');
      expect(html).toContain('204.0 min saved');
    });
  });

  describe('CaseBreakdownTable', () => {
    it('renders compliance constraints, case roster, and evidence safeguards', () => {
      const html = renderToStaticMarkup(
        createElement(CaseBreakdownTable, {
          result: mockResult,
        })
      );

      expect(html).toContain('Compliance Eligibility Constraints &amp; Evidence Verification');
      expect(html).toContain('Audit Guard Active');
      expect(html).toContain('1. Conformance Protection');
      expect(html).toContain('2. Data Quality Boundary');
      expect(html).toContain('3. Source Immutability');

      // Case list
      expect(html).toContain('All Evaluated Cases');
      expect(html).toContain('Eligible Only');
      expect(html).toContain('Excluded by Guard');
      expect(html).toContain('C-101');
      expect(html).toContain('C-999');
      expect(html).toContain('Excluded');
    });
  });

  describe('ImpactVisualCharts', () => {
    it('renders duration comparison, queue time saved, and eligibility charts', () => {
      const html = renderToStaticMarkup(
        createElement(ImpactVisualCharts, {
          scenarios: [mockScenario],
          results: { [mockScenario.id]: mockResult },
        })
      );

      expect(html).toContain('Median &amp; Mean Elapsed Duration (min)');
      expect(html).toContain('Projected Queue Time Saved (min)');
      expect(html).toContain('Case Population &amp; Compliance Guard Ratio');
      expect(html).toContain('Approval Fast-Track');
      expect(html).toContain('+204.0 min saved');
    });
  });
});
