import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DatasetMetadata } from '../../../src/contracts/handoff';
import type { ProcessAnalyticsSummary } from '../../../src/intelligence/analytics';
import { WorkspaceDatasetProvider } from '../../../src/components/workspace/navigation';
import {
  LiveOverviewDashboard,
  OverviewDashboardView,
  buildOverviewMetricsFromApi,
  fetchOverviewData,
  formatOverviewCount,
  formatOverviewMinutes,
  formatOverviewNumber,
  formatOverviewPercent,
  formatOverviewText,
  type OverviewMetricsData,
} from '../../../src/components/workspace/overview';

function renderOverview(
  props: Parameters<typeof OverviewDashboardView>[0],
): string {
  return renderToStaticMarkup(createElement(OverviewDashboardView, props));
}

describe('overview value formatters', () => {
  it('renders nullish and non-finite values as Unknown', () => {
    expect(formatOverviewCount(null)).toBe('Unknown');
    expect(formatOverviewCount(undefined)).toBe('Unknown');
    expect(formatOverviewCount(Number.NaN)).toBe('Unknown');
    expect(formatOverviewNumber(null)).toBe('Unknown');
    expect(formatOverviewMinutes(null)).toBe('Unknown');
    expect(formatOverviewPercent(null)).toBe('Unknown');
    expect(formatOverviewText(null)).toBe('Unknown');
    expect(formatOverviewText('   ')).toBe('Unknown');
  });

  it('preserves zero as 0 rather than Unknown', () => {
    expect(formatOverviewCount(0)).toBe('0');
    expect(formatOverviewCount(-0)).toBe('0');
    expect(formatOverviewNumber(0)).toBe('0');
    expect(formatOverviewMinutes(0)).toBe('0 min');
    expect(formatOverviewPercent(0)).toBe('0%');
  });

  it('formats non-zero measurements cleanly', () => {
    expect(formatOverviewCount(1250)).toBe('1,250');
    expect(formatOverviewNumber(42.5)).toBe('42.5');
    expect(formatOverviewMinutes(12.25)).toBe('12.25 min');
    expect(formatOverviewPercent(64.5)).toBe('64.5%');
  });
});

describe('OverviewDashboardView states', () => {
  it('renders an honest empty state with a link to /imports', () => {
    const html = renderOverview({ state: { status: 'empty' } });

    expect(html).toContain('Overview');
    expect(html).toContain('No dataset loaded');
    expect(html).toContain('No dataset imported yet');
    expect(html).toContain('href="/imports"');
    expect(html).toContain('Import workbook');
  });

  it('renders the loading state with status semantics', () => {
    const html = renderOverview({
      state: {
        status: 'loading',
        label: 'Loading synthetic snapshot…',
      },
    });

    expect(html).toContain('role="status"');
    expect(html).toContain('Loading synthetic snapshot…');
  });

  it('renders the error state with alert semantics and error code', () => {
    const html = renderOverview({
      state: {
        status: 'error',
        code: 'SNAPSHOT_UNAVAILABLE',
        message: 'Could not read prepared summary.',
      },
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain('Error: SNAPSHOT_UNAVAILABLE');
    expect(html).toContain('Could not read prepared summary.');
    expect(html).toContain('href="/imports"');
  });

  it('renders populated synthetic metrics including zero values as 0', () => {
    const syntheticZeroData: OverviewMetricsData = {
      datasetLabel: 'Synthetic verification fixture',
      totalCases: 0,
      completedCases: 0,
      incompleteCases: 0,
      mandatoryGaps: 0,
      medianElapsedMin: 0,
      leadingBottleneck: {
        activity: 'Manual Approval',
        waitMin: 0,
        detail: 'Synthetic zero-wait step',
      },
      topVariants: [
        {
          id: 'v-0',
          label: 'Request → Close',
          caseCount: 0,
          sharePct: 0,
          medianElapsedMin: 0,
        },
      ],
    };

    const html = renderOverview({
      state: { status: 'ready', data: syntheticZeroData },
    });

    expect(html).toContain('Synthetic verification fixture');
    expect(html).toContain('Total Cases');
    expect(html).toContain('Completed Cases');
    expect(html).toContain('Incomplete Cases');
    expect(html).toContain('Mandatory Gaps');
    expect(html).toContain('Median Elapsed Time (min)');
    expect(html).toContain('0 gaps');
    expect(html).toContain('Manual Approval');
    expect(html).toContain('0 min');
    expect(html).toContain('Request → Close');
    expect(html).toContain('0%');
    expect(html).toContain('Cycle Time Profile');
    expect(html).toContain('Case Outcome Distribution');
    expect(html).not.toContain('Unknown');
  });

  it('renders null prepared metrics, bottleneck, and variants as Unknown', () => {
    const unknownData: OverviewMetricsData = {
      datasetLabel: 'Synthetic partial fixture',
      totalCases: null,
      completedCases: null,
      incompleteCases: null,
      mandatoryGaps: null,
      medianElapsedMin: null,
      leadingBottleneck: null,
      topVariants: null,
    };

    const html = renderOverview({
      state: { status: 'ready', data: unknownData },
    });

    expect(html).toContain('Synthetic partial fixture');
    const unknownMatches = html.match(/Unknown/g) ?? [];
    expect(unknownMatches.length).toBeGreaterThanOrEqual(8);
  });
});

function makeDurationStats(median: number | null, mean: number | null = median) {
  return {
    count: median === null ? 0 : 1,
    excludedCount: 0,
    mean,
    median,
    p90: median,
    max: median,
    total: median,
  };
}

function makeMetadata(overrides?: Partial<DatasetMetadata>): DatasetMetadata {
  return {
    datasetId: 'ds-1',
    name: 'Alpha Workbook',
    inputHash: 'hash-1',
    scenario: 'procurement',
    importedAtMs: 1732800000000,
    schemaVersion: '2',
    engineVersion: '0.2.0',
    status: 'ready',
    counts: {
      cases: 5,
      events: 12,
      completed: 3,
      inProgress: 2,
      unknown: 0,
    },
    health: {
      datasetId: 'ds-1',
      status: 'ready',
      counts: { rawEvents: 12, accepted: 12, ignored: 0, quarantined: 0, cases: 5 },
      issues: [],
    },
    ...overrides,
  };
}

function makeAnalytics(
  overrides?: Partial<ProcessAnalyticsSummary>,
): ProcessAnalyticsSummary {
  return {
    totalCases: 5,
    elapsed: {
      finalElapsed: makeDurationStats(45),
      observedElapsed: makeDurationStats(20),
      unknownElapsedCount: 0,
    },
    activities: {},
    rankings: {
      byAverageWait: [
        { activity: 'Approval', meanWait: 18.5, sampleCount: 3 },
      ],
      byCumulativeWait: [],
      byP90Wait: [],
    },
    groupings: {
      byDepartment: [],
      byPriority: [],
      byComplexity: [],
      bySite: [],
      byChannel: [],
    },
    ...overrides,
  };
}

describe('buildOverviewMetricsFromApi and fetchOverviewData', () => {
  it('maps canonical metadata, analytics, and process variants while marking missing mandatoryGaps Unknown', () => {
    const data = buildOverviewMetricsFromApi(makeMetadata(), makeAnalytics(), {
      variants: [
        {
          key: 'v1',
          path: ['Intake', 'Approval'],
          caseCount: 4,
          percentage: 80,
          completedCaseCount: 3,
          caseIds: ['C1', 'C2', 'C3', 'C4'],
        },
      ],
      graph: { nodes: [], edges: [], totalCases: 5, totalTransitions: 1 },
      totalCases: 5,
      sopSteps: [],
    });

    expect(data.datasetLabel).toBe('Alpha Workbook (procurement)');
    expect(data.totalCases).toBe(5);
    expect(data.completedCases).toBe(3);
    expect(data.incompleteCases).toBe(2);
    expect(data.mandatoryGaps).toBeNull();
    expect(data.topVariants).toEqual([
      {
        id: 'v1',
        label: 'Intake → Approval',
        steps: ['Intake', 'Approval'],
        caseCount: 4,
        sharePct: 80,
      },
    ]);
    expect(data.medianElapsedMin).toBe(45);
    expect(data.elapsedSubtitle).toContain('Final (completed)');
    expect(data.elapsedSubtitle).toContain('Observed: 20 min');
    expect(data.leadingBottleneck).toEqual({
      activity: 'Approval',
      waitMin: 18.5,
      detail: '3 samples · mean wait',
    });

    const html = renderOverview({ state: { status: 'ready', data } });
    expect(html).toContain('Approval');
    expect(html).toContain('18.5 min');
    expect(html).toContain('Intake → Approval');
    expect(html).toContain('80%');
    expect(html).toContain('href="/cases?status=Completed"');
    expect(html).toContain('href="/cases?status=In%20progress"');
    expect(html).toContain('Unknown');
  });

  it('distinguishes observed-only timing from final timing and preserves zero', () => {
    const observedOnly = buildOverviewMetricsFromApi(
      makeMetadata({
        counts: { cases: 0, events: 0, completed: 0, inProgress: 0, unknown: 0 },
      }),
      makeAnalytics({
        totalCases: 0,
        elapsed: {
          finalElapsed: makeDurationStats(null),
          observedElapsed: makeDurationStats(0),
          unknownElapsedCount: 0,
        },
        rankings: { byAverageWait: [], byCumulativeWait: [], byP90Wait: [] },
      }),
    );

    expect(observedOnly.totalCases).toBe(0);
    expect(observedOnly.completedCases).toBe(0);
    expect(observedOnly.medianElapsedMin).toBe(0);
    expect(observedOnly.elapsedSubtitle).toBe('Observed elapsed (in-progress cases)');
  });

  it('fetches metadata and analytics with AbortSignal and handles errors', async () => {
    const controller = new AbortController();
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/analytics')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: makeAnalytics() }),
        };
      }
      if (url.endsWith('/process')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              variants: [],
              graph: { nodes: [], edges: [], totalCases: 5, totalTransitions: 0 },
              totalCases: 5,
              sopSteps: [],
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: makeMetadata() }),
      };
    });

    const okResult = await fetchOverviewData(
      'ds-1',
      mockFetch as unknown as typeof fetch,
      controller.signal,
    );
    expect(okResult.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    const failFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({
        error: { code: 'DATASET_NOT_FOUND', message: 'Dataset not found.' },
      }),
    });
    const failResult = await fetchOverviewData(
      'missing',
      failFetch as unknown as typeof fetch,
    );
    expect(failResult).toEqual({
      ok: false,
      code: 'DATASET_NOT_FOUND',
      message: 'Dataset not found.',
    });
  });

  it('renders loading, empty, and error states via LiveOverviewDashboard', () => {
    const loadingHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'loading', options: [] } },
        createElement(LiveOverviewDashboard),
      ),
    );
    expect(loadingHtml).toContain('role="status"');
    expect(loadingHtml).toContain('Loading workspace datasets…');

    const emptyHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(LiveOverviewDashboard),
      ),
    );
    expect(emptyHtml).toContain('No dataset imported yet');
    expect(emptyHtml).toContain('href="/imports"');

    const errorHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        {
          config: {
            status: 'error',
            options: [],
            statusMessage: 'Dataset API offline.',
          },
        },
        createElement(LiveOverviewDashboard),
      ),
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Dataset API offline.');
  });
});
