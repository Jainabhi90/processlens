import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ReplayPage from '../../../src/app/(workspace)/replay/page';
import * as DatasetContextModule from '../../../src/components/workspace/navigation/DatasetContext';

describe('AR-07: Replay Screen UI Integration', () => {
  it('renders honest empty prompt when no dataset is active', () => {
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

    const html = renderToStaticMarkup(createElement(ReplayPage));
    expect(html).toContain('Upload and select a dataset to inspect as-of process states and historical lifecycle replays.');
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

    const html = renderToStaticMarkup(createElement(ReplayPage));
    expect(html).toContain('Dataset service is unavailable.');
  });

  it('renders historical clock, controls, speeds, and historical-only label for active dataset', () => {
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

    const html = renderToStaticMarkup(createElement(ReplayPage));
    expect(html).toContain('Historical Digital Twin &amp; Timeline Replay');
    expect(html).toContain('Historical data only');
    expect(html).toContain('Historical Clock (Kolkata)');
  });
});
