import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OverviewDashboardView } from '../../src/components/workspace/overview';
import { BenchmarkResultsView } from '../../src/components/workspace/benchmark';
import {
  WorkspaceDatasetProvider,
} from '../../src/components/workspace/navigation/DatasetContext';
import ProcessPage from '../../src/app/(workspace)/process/page';
import IntelligencePage from '../../src/app/(workspace)/intelligence/page';

describe('Q8 Product Acceptance: UI View Readiness, Layout and Responsive SSR Integrity', () => {
  it('renders Overview workspace view with honest labels and empty state semantics', () => {
    const emptyMarkup = renderToStaticMarkup(
      createElement(OverviewDashboardView, {
        state: { status: 'empty' },
      })
    );
    expect(emptyMarkup).toContain('Overview');
    expect(emptyMarkup).toContain('No dataset loaded');
    expect(emptyMarkup).toContain('href="/imports"');
  });

  it('renders Benchmark results table with proper column headers and numeric integrity', () => {
    const markup = renderToStaticMarkup(
      createElement(BenchmarkResultsView, {
        dataset: { datasetId: 'ds-acceptance', label: 'Acceptance Dataset' },
        selectedScenarioLabel: 'Procurement',
        state: {
          status: 'ready',
          rows: [
            {
              caseId: 'CASE-Q8',
              path: ['Step 1', 'Step 2'],
              completedPath: ['Step 1', 'Step 2'],
              activities: [],
              status: 'Completed',
              elapsedMin: 45.5,
              elapsedKind: 'final',
              longestWait: null,
              route: 'Standard',
              flags: ['STANDARD_PATH'],
              evidenceIds: [],
              dataQuality: 'complete',
            },
          ],
        },
      })
    );

    expect(markup).toContain('CASE-Q8');
    expect(markup).toContain('45.5 min');
    expect(markup).toContain('Final');
    expect(markup).toContain('STANDARD_PATH');
    expect(markup).toContain('Procurement');
    expect(markup).toContain('Ordered Path');
  });

  it('renders Process and Intelligence views under WorkspaceDatasetProvider cleanly without throwing', () => {
    const processMarkup = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(ProcessPage)
      )
    );
    expect(processMarkup).toContain('Upload and select a dataset to view process discovery.');

    const intelligenceMarkup = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(IntelligencePage)
      )
    );
    expect(intelligenceMarkup).toContain('Upload and select a dataset to view intelligence insights.');
  });
});
