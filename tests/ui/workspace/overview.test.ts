import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  OverviewDashboardView,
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
