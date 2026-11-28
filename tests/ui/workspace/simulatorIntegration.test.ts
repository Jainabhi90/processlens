import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import SimulatorPage from '../../../src/app/(workspace)/simulator/page';
import * as DatasetContextModule from '../../../src/components/workspace/navigation/DatasetContext';

describe('AR-05 / AR-08: Simulator UI Integration', () => {
  it('renders honest empty prompt when no dataset is selected', () => {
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

    const html = renderToStaticMarkup(createElement(SimulatorPage));
    expect(html).toContain('Turn your event log into a clearer next step.');
  });

  it('renders unavailable state when dataset service is unavailable', () => {
    vi.spyOn(DatasetContextModule, 'useOptionalWorkspaceDataset').mockReturnValue({
      activeDatasetId: 'ds-test',
      activeDataset: null,
      status: 'unavailable',
      options: [],
      selectedCaseId: null,
      selectDataset: vi.fn(),
      selectCase: vi.fn(),
      clearCaseSelection: vi.fn(),
      refreshDatasets: vi.fn().mockResolvedValue(undefined),
    });

    const html = renderToStaticMarkup(createElement(SimulatorPage));
    expect(html).toContain('We couldn’t connect to your workspace');
    expect(html).toContain('Try again');
    expect(html).not.toContain('Run Simulation');
  });

  it('renders simulation form with activity selector and fraction control for active dataset', () => {
    vi.spyOn(DatasetContextModule, 'useOptionalWorkspaceDataset').mockReturnValue({
      activeDatasetId: 'ds-active',
      activeDataset: { datasetId: 'ds-active', name: 'Active DS', scenario: 'procurement' },
      status: 'ready',
      options: [{ datasetId: 'ds-active', name: 'Active DS', scenario: 'procurement' }],
      selectedCaseId: null,
      selectDataset: vi.fn(),
      selectCase: vi.fn(),
      clearCaseSelection: vi.fn(),
      refreshDatasets: vi.fn().mockResolvedValue(undefined),
    });

    const html = renderToStaticMarkup(createElement(SimulatorPage));
    expect(html).toContain('Simulator');
    expect(html).toContain('Target Activity');
    expect(html).toContain('Wait Reduction');
    expect(html).toContain('Run Simulation');
  });
});
