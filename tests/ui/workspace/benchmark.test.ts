import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CaseResult } from '../../../src/contracts';
import { syntheticSnapshot } from '../../../src/fixtures/synthetic';
import {
  BenchmarkResultsView,
  BenchmarkWorkspaceView,
} from '../../../src/components/workspace/benchmark';

describe('BenchmarkWorkspaceView', () => {
  it('renders /benchmark empty state with verified scenario selector, disabled import/export buttons, and pending notice', () => {
    const html = renderToStaticMarkup(
      createElement(BenchmarkWorkspaceView, {
        state: { status: 'empty' },
      }),
    );

    expect(html).toContain('Benchmark');
    expect(html).toContain('Scenario:');
    expect(html).toContain('Procurement');
    expect(html).toContain('None loaded');
    expect(html).toContain('No benchmark results yet');
    expect(html).toContain('Import and export are pending');
    expect(html).toContain('type="file"');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Download CSV<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Download JSON<\/button>/);
  });
});

describe('BenchmarkResultsView', () => {
  it('displays explicit dataset, preserves ordered paths, shows 0 as 0 and null longestWait as Unknown, and lists all flags and quality', () => {
    const edgeRow: CaseResult = {
      caseId: 'SYN-BENCH-EDGE',
      path: ['Zebra Step', 'Alpha Step', 'Middle Step'],
      completedPath: [],
      activities: [],
      status: 'In progress',
      elapsedMin: 0,
      elapsedKind: 'observed',
      longestWait: null,
      route: 'Custom',
      flags: ['FLAG_ONE', 'FLAG_TWO', 'ZERO_DURATION'],
      evidenceIds: [],
      dataQuality: 'partial',
    };

    const html = renderToStaticMarkup(
      createElement(BenchmarkResultsView, {
        dataset: {
          datasetId: 'syn-bench-1',
          label: 'Synthetic benchmark dataset',
        },
        selectedScenarioLabel: 'Procurement',
        state: {
          status: 'ready',
          rows: [edgeRow, syntheticSnapshot.cases[0]],
        },
      }),
    );

    expect(html).toContain('Synthetic benchmark dataset (syn-bench-1)');
    expect(html).toContain('Procurement');
    expect(html).toContain('SYN-BENCH-EDGE');
    expect(html).toContain('0 min');
    expect(html).toContain('Observed');
    expect(html).toContain('Unknown');
    expect(html).toContain('Partial');
    expect(html).toContain('FLAG_ONE');
    expect(html).toContain('FLAG_TWO');
    expect(html).toContain('ZERO_DURATION');

    // Ordered path Zebra -> Alpha -> Middle must be preserved in DOM order
    const zebraPos = html.indexOf('Zebra Step');
    const alphaPos = html.indexOf('Alpha Step');
    const middlePos = html.indexOf('Middle Step');
    expect(zebraPos).toBeGreaterThan(-1);
    expect(zebraPos).toBeLessThan(alphaPos);
    expect(alphaPos).toBeLessThan(middlePos);

    // Second row from synthetic fixture
    expect(html).toContain('SYN-1');
    expect(html).toContain('3 min');
    expect(html).toContain('Final');
    expect(html).toContain('1 min — Request (SYN-STEP-1)');
    expect(html).toContain('Complete');
  });

  it('renders loading and error states cleanly', () => {
    const loadingHtml = renderToStaticMarkup(
      createElement(BenchmarkResultsView, {
        state: { status: 'loading' },
      }),
    );
    expect(loadingHtml).toContain('role="status"');

    const errorHtml = renderToStaticMarkup(
      createElement(BenchmarkResultsView, {
        state: {
          status: 'error',
          code: 'BENCHMARK_UNAVAILABLE',
          message: 'Could not load benchmark results.',
        },
      }),
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Error: BENCHMARK_UNAVAILABLE');
  });
});
