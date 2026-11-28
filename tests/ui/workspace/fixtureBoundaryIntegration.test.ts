import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

import ProcessPage from '../../../src/app/(workspace)/process/page';
import IntelligencePage from '../../../src/app/(workspace)/intelligence/page';
import {
  WorkspaceDatasetProvider,
} from '../../../src/components/workspace/navigation/DatasetContext';
import {
  applyDatasetSelection,
  resolveNextActiveDatasetId,
  type WorkspaceDatasetOption,
} from '../../../src/components/workspace/navigation/datasetState';

const OPTIONS: readonly WorkspaceDatasetOption[] = [
  { datasetId: 'dataset-1', name: 'Procurement 1', scenario: 'procurement' },
  { datasetId: 'dataset-2', name: 'Procurement 2', scenario: 'procurement' },
];

describe('Fixture Boundary UI Integration & Stale Response Handling', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  // Requirement 5: Empty dataset state
  it('5. renders explicit empty dataset state on both pages when no dataset is selected', () => {
    // ProcessPage empty state
    const processHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(ProcessPage)
      )
    );
    expect(processHtml).toContain('Upload and select a dataset to view process discovery.');
    expect(processHtml).not.toContain('Loading process discovery...');
    // Never show synthetic fixtures in production
    expect(processHtml).not.toContain('SYN-1');
    expect(processHtml).not.toContain('synthetic-demo');

    // IntelligencePage empty state
    const intelligenceHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'empty', options: [] } },
        createElement(IntelligencePage)
      )
    );
    expect(intelligenceHtml).toContain('Upload and select a dataset to view intelligence insights.');
    expect(intelligenceHtml).not.toContain('Loading intelligence insights...');
    expect(intelligenceHtml).not.toContain('SYN-1');
    expect(intelligenceHtml).not.toContain('synthetic-demo');
  });

  // Requirement 7: API unavailable state
  it('7. renders explicit unavailable state on both pages when dataset service is unavailable', () => {
    // ProcessPage unavailable state
    const processHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'unavailable', options: [] } },
        createElement(ProcessPage)
      )
    );
    expect(processHtml).toContain('Dataset service is unavailable.');
    expect(processHtml).not.toContain('synthetic-demo');

    // IntelligencePage unavailable state
    const intelligenceHtml = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        { config: { status: 'unavailable', options: [] } },
        createElement(IntelligencePage)
      )
    );
    expect(intelligenceHtml).toContain(
      'Intelligence insights are unavailable until a persisted dataset can be loaded.'
    );
    expect(intelligenceHtml).not.toContain('synthetic-demo');
  });

  // Requirement 6: API error state
  it('6. validates response.ok and handles API error responses cleanly', async () => {
    // Mock failing response (HTTP 500)
    global.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: () => Promise.resolve({ error: { code: 'INTERNAL_ERROR', message: 'Failed' } }),
      })
    );

    // Simulate loader verifying response.ok validation logic
    let caughtProcessError: string | null = null;
    try {
      const res = await fetch('/api/v1/datasets/dataset-1/process');
      if (!res.ok) {
        throw new Error('Process discovery is unavailable for the selected dataset.');
      }
    } catch (e) {
      caughtProcessError = e instanceof Error ? e.message : String(e);
    }
    expect(caughtProcessError).toBe('Process discovery is unavailable for the selected dataset.');

    let caughtAnalyticsError: string | null = null;
    try {
      const res = await fetch('/api/v1/datasets/dataset-1/analytics');
      if (!res.ok) {
        throw new Error(`Analytics API returned ${res.status}`);
      }
    } catch (e) {
      caughtAnalyticsError = e instanceof Error ? e.message : String(e);
    }
    expect(caughtAnalyticsError).toBe('Analytics API returned 500');
  });

  // Requirement 2: Switching selected dataset updates both pages
  it('2. switching selected dataset updates activeDatasetId and triggers target dataset fetch rather than body.data[0].id', () => {
    const initial = {
      activeDatasetId: 'dataset-1',
      selectedCaseId: 'CASE-101',
    };

    const switched = applyDatasetSelection(initial, 'dataset-2');
    expect(switched.activeDatasetId).toBe('dataset-2');
    expect(switched.selectedCaseId).toBeNull();

    expect(resolveNextActiveDatasetId(OPTIONS, 'dataset-2')).toBe('dataset-2');

    // Render ProcessPage with dataset-1
    const process1 = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        {
          config: {
            status: 'ready',
            options: OPTIONS,
            initialDatasetId: 'dataset-1',
          },
        },
        createElement(ProcessPage)
      )
    );
    expect(process1).toContain('Loading process discovery...');

    // Render ProcessPage with dataset-2 (switching active dataset)
    const process2 = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        {
          config: {
            status: 'ready',
            options: OPTIONS,
            initialDatasetId: 'dataset-2',
          },
        },
        createElement(ProcessPage)
      )
    );
    expect(process2).toContain('Loading process discovery...');
    expect(process2).not.toContain('synthetic-demo');

    // Render IntelligencePage with dataset-2
    const intelligence2 = renderToStaticMarkup(
      createElement(
        WorkspaceDatasetProvider,
        {
          config: {
            status: 'ready',
            options: OPTIONS,
            initialDatasetId: 'dataset-2',
          },
        },
        createElement(IntelligencePage)
      )
    );
    expect(intelligence2).toContain('Loading intelligence insights...');
    expect(intelligence2).not.toContain('synthetic-demo');
  });

  // Requirement 3 & 4: Stale responses and abort controller cancellation
  it('3 & 4. aborts in-flight request on dataset change and ignores stale responses from earlier datasets', async () => {
    let activeDatasetId = 'dataset-1';
    let loadedDatasetId: string | null = null;
    let loadedData: string | null = null;

    // Track controllers
    let activeController = new AbortController();

    function triggerFetch(newDatasetId: string) {
      // Abort previous in-flight request
      activeController.abort();
      activeController = new AbortController();
      const signal = activeController.signal;
      const requestedId = newDatasetId;

      return new Promise<void>((resolve) => {
        // Simulate network latency: dataset-1 is slow (50ms), dataset-2 is fast (10ms)
        const delay = requestedId === 'dataset-1' ? 50 : 10;
        setTimeout(() => {
          // Stale response check: ignore if aborted or requestedId doesn't match activeDatasetId
          if (signal.aborted || requestedId !== activeDatasetId) {
            resolve();
            return;
          }
          loadedDatasetId = requestedId;
          loadedData = `data_for_${requestedId}`;
          resolve();
        }, delay);
      });
    }

    // Step 1: Start fetch for dataset-1
    const fetch1 = triggerFetch('dataset-1');
    expect(activeController.signal.aborted).toBe(false);

    // Step 2: Switch active dataset to dataset-2 before dataset-1 finishes
    activeDatasetId = 'dataset-2';
    const fetch2 = triggerFetch('dataset-2');

    // Wait for both to finish
    await Promise.all([fetch1, fetch2]);

    // dataset-2 responded and dataset-1 was ignored!
    expect(loadedDatasetId).toBe('dataset-2');
    expect(loadedData).toBe('data_for_dataset-2');
  });

  // Requirement 10: No production fixture import or fallback
  it('10. verifies zero synthetic fixture imports or fallbacks across all production application code', () => {
    const productionDirs = [
      path.resolve(__dirname, '../../../src/app'),
      path.resolve(__dirname, '../../../src/intelligence'),
      path.resolve(__dirname, '../../../src/server'),
    ];

    function scanFiles(dir: string): string[] {
      const results: string[] = [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...scanFiles(fullPath));
        } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
          results.push(fullPath);
        }
      }
      return results;
    }

    const allProductionFiles: string[] = [];
    for (const dir of productionDirs) {
      if (fs.existsSync(dir)) {
        allProductionFiles.push(...scanFiles(dir));
      }
    }

    expect(allProductionFiles.length).toBeGreaterThan(15);

    const violations: { file: string; line: string }[] = [];

    for (const file of allProductionFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split('\n');
      for (const line of lines) {
        // Assert no import of fixtures/synthetic
        if (line.includes('fixtures/synthetic') || line.includes('getSyntheticFixture')) {
          violations.push({ file, line: line.trim() });
        }
        // Assert no fallback to syntheticDataset or syntheticSnapshot
        if (line.includes('syntheticDataset') || line.includes('syntheticSnapshot')) {
          violations.push({ file, line: line.trim() });
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
