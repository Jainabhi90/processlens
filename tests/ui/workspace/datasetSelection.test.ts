import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

let mockPathname = '/';
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

import type { DatasetMetadata } from '../../../src/contracts/handoff';
import {
  DatasetSelector,
  WorkspaceDatasetProvider,
  WorkspaceShell,
  applyDatasetSelection,
  datasetMetadataToOption,
  fetchWorkspaceDatasets,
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

const CANONICAL_METADATA: readonly DatasetMetadata[] = [
  {
    datasetId: 'ds-alpha',
    name: 'Client Delivery Run A',
    inputHash: 'hash-alpha',
    scenario: 'client-delivery',
    importedAtMs: 1732800000000,
    schemaVersion: '2',
    engineVersion: '0.2.0',
    status: 'ready',
    counts: {
      cases: 12,
      events: 48,
      completed: 10,
      inProgress: 2,
      unknown: 0,
    },
    health: {
      datasetId: 'ds-alpha',
      status: 'ready',
      counts: {
        rawEvents: 48,
        accepted: 48,
        ignored: 0,
        quarantined: 0,
        cases: 12,
      },
      issues: [],
    },
  },
  {
    datasetId: 'ds-beta',
    name: 'IT Incident Run B',
    inputHash: 'hash-beta',
    scenario: 'it-incident',
    importedAtMs: 1732800060000,
    schemaVersion: '2',
    engineVersion: '0.2.0',
    status: 'partial',
    counts: {
      cases: 8,
      events: 30,
      completed: 6,
      inProgress: 1,
      unknown: 1,
    },
    health: {
      datasetId: 'ds-beta',
      status: 'partial',
      counts: {
        rawEvents: 32,
        accepted: 30,
        ignored: 1,
        quarantined: 1,
        cases: 8,
      },
      issues: [],
    },
  },
];

describe('dataset state helpers', () => {
  it('clears stale case selection when changing between two datasets sharing a case ID', () => {
    const initial = {
      activeDatasetId: 'ds-alpha',
      selectedCaseId: 'CASE-SHARED-1',
    };

    const same = applyDatasetSelection(initial, 'ds-alpha');
    expect(same).toEqual({
      activeDatasetId: 'ds-alpha',
      selectedCaseId: 'CASE-SHARED-1',
    });

    const switched = applyDatasetSelection(initial, 'ds-beta');
    expect(switched).toEqual({
      activeDatasetId: 'ds-beta',
      selectedCaseId: null,
    });
  });

  it('preserves valid selection on refresh and falls back safely when removed', () => {
    const refreshed = CANONICAL_METADATA.map(datasetMetadataToOption);
    expect(resolveNextActiveDatasetId([], 'ds-alpha')).toBeNull();
    expect(resolveNextActiveDatasetId(refreshed)).toBe('ds-alpha');
    expect(resolveNextActiveDatasetId(refreshed, 'ds-beta')).toBe('ds-beta');
    expect(resolveNextActiveDatasetId(refreshed, 'removed-id')).toBe('ds-alpha');
  });

  it('maps canonical DatasetMetadata and falls back to datasetId when name is blank', () => {
    const mapped = datasetMetadataToOption(CANONICAL_METADATA[0]!);
    expect(mapped).toEqual({
      datasetId: 'ds-alpha',
      name: 'Client Delivery Run A',
      scenario: 'client-delivery',
      metadata: CANONICAL_METADATA[0],
    });

    const blankName = datasetMetadataToOption({
      ...CANONICAL_METADATA[1]!,
      name: '   ',
    });
    expect(blankName.name).toBe('ds-beta');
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

describe('fetchWorkspaceDatasets', () => {
  it('loads ready datasets from GET /api/v1/datasets with AbortSignal', async () => {
    const controller = new AbortController();
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: CANONICAL_METADATA,
        meta: { datasetId: null, schemaVersion: '2', engineVersion: '0.2.0' },
      }),
    });

    const result = await fetchWorkspaceDatasets(
      mockFetch as unknown as typeof fetch,
      controller.signal,
    );

    expect(mockFetch).toHaveBeenCalledWith('/api/v1/datasets', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    expect(result.status).toBe('ready');
    expect(result.options).toHaveLength(2);
    expect(result.options[0]?.datasetId).toBe('ds-alpha');
    expect(result.options[1]?.scenario).toBe('it-incident');
  });

  it('returns empty state when GET /api/v1/datasets returns []', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: [],
        meta: { datasetId: null, schemaVersion: '2', engineVersion: '0.2.0' },
      }),
    });

    const result = await fetchWorkspaceDatasets(
      mockFetch as unknown as typeof fetch,
    );

    expect(result).toEqual({
      status: 'empty',
      options: [],
    });
  });

  it('returns error state with API error message on non-OK responses', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({
        error: {
          code: 'INTERNAL_FAILURE',
          message: 'Database unavailable.',
        },
      }),
    });

    const result = await fetchWorkspaceDatasets(
      mockFetch as unknown as typeof fetch,
    );

    expect(result).toEqual({
      status: 'error',
      options: [],
      statusMessage: 'Database unavailable.',
    });
  });
});

describe('WorkspaceShell DatasetSelector states', () => {
  it('starts in loading state on normal workspace routes when wired to GET /api/v1/datasets', () => {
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
    expect(html).toContain('Loading datasets…');
  });

  it('supports loading, empty, error, and unavailable dataset selector states', () => {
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

    const errorHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        {
          config: {
            status: 'error',
            options: [],
            statusMessage: 'Database unavailable.',
          },
        },
        createElement(DatasetSelector),
      ),
    );
    expect(errorHtml).toContain('disabled');
    expect(errorHtml).toContain('Failed to load datasets');
    expect(errorHtml).toContain('Load error');
    expect(errorHtml).toContain('Database unavailable.');

    const unavailableHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'unavailable', options: [] } },
        createElement(DatasetSelector),
      ),
    );
    expect(unavailableHtml).toContain('disabled');
    expect(unavailableHtml).toContain('Dataset unavailable (API pending)');
  });

  it('renders prepared options with ID, display name, and scenario', () => {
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
