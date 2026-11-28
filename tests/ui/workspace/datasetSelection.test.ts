import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

let mockPathname = '/';
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

import {
  DatasetSelector,
  WorkspaceDatasetProvider,
  WorkspaceShell,
  applyDatasetSelection,
  isCaseDetailPathname,
  resolveNextActiveDatasetId,
  type WorkspaceDatasetOption,
} from '../../../src/components/workspace/navigation';

const SYNTHETIC_OPTIONS: readonly WorkspaceDatasetOption[] = [
  {
    datasetId: 'synthetic-demo',
    name: 'Synthetic Procurement Demo',
    scenario: 'procurement',
  },
  {
    datasetId: 'synthetic-benchmark',
    name: 'Synthetic Baseline Run',
    scenario: 'procurement',
  },
];

describe('dataset state helpers', () => {
  it('clears stale case selection when changing datasets', () => {
    const initial = {
      activeDatasetId: 'synthetic-demo',
      selectedCaseId: 'SYN-1',
    };

    const same = applyDatasetSelection(initial, 'synthetic-demo');
    expect(same).toEqual({
      activeDatasetId: 'synthetic-demo',
      selectedCaseId: 'SYN-1',
    });

    const switched = applyDatasetSelection(initial, 'synthetic-benchmark');
    expect(switched).toEqual({
      activeDatasetId: 'synthetic-benchmark',
      selectedCaseId: null,
    });
  });

  it('resolves active dataset ID safely across options', () => {
    expect(resolveNextActiveDatasetId([], 'synthetic-demo')).toBeNull();
    expect(resolveNextActiveDatasetId(SYNTHETIC_OPTIONS)).toBe(
      'synthetic-demo',
    );
    expect(
      resolveNextActiveDatasetId(SYNTHETIC_OPTIONS, 'synthetic-benchmark'),
    ).toBe('synthetic-benchmark');
    expect(resolveNextActiveDatasetId(SYNTHETIC_OPTIONS, 'missing-id')).toBe(
      'synthetic-demo',
    );
  });

  it('distinguishes case detail routes from /cases list route', () => {
    expect(isCaseDetailPathname('/')).toBe(false);
    expect(isCaseDetailPathname('/cases')).toBe(false);
    expect(isCaseDetailPathname('/cases/')).toBe(false);
    expect(isCaseDetailPathname('/cases/SYN-1')).toBe(true);
    expect(isCaseDetailPathname('/cases/CASE-101/')).toBe(true);
    expect(isCaseDetailPathname('/dataset-preview/cases/SYN-1')).toBe(true);
    expect(isCaseDetailPathname('/imports')).toBe(false);
  });
});

describe('WorkspaceShell DatasetSelector states', () => {
  it('shows dataset selection as unavailable on normal workspace routes by default', () => {
    mockPathname = '/';
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceShell,
        null,
        createElement('div', null, 'Workspace body'),
      ),
    );

    expect(html).toContain('aria-label="Active dataset"');
    expect(html).toContain('disabled');
    expect(html).toContain('Dataset unavailable (API pending)');
    expect(html).toContain(
      'Dataset selection is unavailable until the dataset list API is connected.',
    );
  });

  it('supports loading and empty dataset selector states', () => {
    const loadingHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'loading', options: [] } },
        createElement(DatasetSelector),
      ),
    );
    expect(loadingHtml).toContain('disabled');
    expect(loadingHtml).toContain('Loading datasets…');

    const emptyHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(DatasetSelector),
      ),
    );
    expect(emptyHtml).toContain('disabled');
    expect(emptyHtml).toContain('No datasets available');
  });

  it('renders prepared synthetic options with ID, display name, and scenario', () => {
    mockPathname = '/cases/SYN-1';
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceShell,
        {
          datasetConfig: {
            status: 'ready',
            options: SYNTHETIC_OPTIONS,
            initialDatasetId: 'synthetic-demo',
          },
        },
        createElement('div', null, 'Case preview'),
      ),
    );

    expect(html).toContain('value="synthetic-demo"');
    expect(html).toContain('Synthetic Procurement Demo (procurement)');
    expect(html).toContain('value="synthetic-benchmark"');
    expect(html).toContain('Synthetic Baseline Run (procurement)');
    expect(html).toContain('Scenario:');
    expect(html).toContain('procurement');
    expect(html).toContain('aria-current="page"');
  });
});
