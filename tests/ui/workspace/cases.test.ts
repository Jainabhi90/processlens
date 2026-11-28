import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CaseResult } from '../../../src/contracts';
import { syntheticSnapshot } from '../../../src/fixtures/synthetic';
import {
  CaseDetailView,
  CaseListView,
  formatCaseCount,
  formatCaseMinutes,
  formatDataQuality,
  formatElapsedKind,
  formatIstTimestamp,
} from '../../../src/components/workspace/cases';

describe('case formatters', () => {
  it('displays epoch milliseconds in IST and keeps 0 distinct from null', () => {
    expect(formatIstTimestamp(null)).toBe('Unknown');
    expect(formatIstTimestamp(undefined)).toBe('Unknown');
    expect(formatIstTimestamp(0)).toContain('1970');
    expect(formatIstTimestamp(0)).toContain('05:30:00 IST');

    const jan2026 = Date.UTC(2026, 0, 1, 4, 30);
    expect(formatIstTimestamp(jan2026)).toContain('2026');
    expect(formatIstTimestamp(jan2026)).toContain('10:00:00 IST');
  });

  it('keeps zero distinct from null for durations and counts', () => {
    expect(formatCaseCount(0)).toBe('0');
    expect(formatCaseCount(null)).toBe('Unknown');
    expect(formatCaseMinutes(0)).toBe('0 min');
    expect(formatCaseMinutes(null)).toBe('Unknown');
    expect(formatElapsedKind('final').label).toBe('Final');
    expect(formatElapsedKind('observed').label).toBe('Observed');
    expect(formatElapsedKind('unknown').label).toBe('Unknown');
    expect(formatDataQuality('complete').label).toBe('Complete');
    expect(formatDataQuality('partial').label).toBe('Partial');
    expect(formatDataQuality('invalid').label).toBe('Invalid');
  });
});

describe('CaseListView', () => {
  it('renders an honest empty state on /cases with a link to /imports', () => {
    const html = renderToStaticMarkup(
      createElement(CaseListView, { state: { status: 'empty' } }),
    );

    expect(html).toContain('Cases');
    expect(html).toContain('No cases available yet');
    expect(html).toContain('href="/imports"');
    expect(html).toContain('Go to Imports');
    expect(html).not.toContain('<input');
  });

  it('renders prepared CaseResult rows with status, route, elapsed kind, and all flags', () => {
    const flaggedRow: CaseResult = {
      ...syntheticSnapshot.cases[0],
      caseId: 'SYN-2',
      status: 'In progress',
      route: 'Expedited',
      elapsedMin: 0,
      elapsedKind: 'observed',
      flags: ['FLAG_ALPHA', 'FLAG_BETA', 'FLAG_GAMMA'],
    };

    const html = renderToStaticMarkup(
      createElement(CaseListView, {
        state: {
          status: 'ready',
          rows: [syntheticSnapshot.cases[0], flaggedRow],
        },
      }),
    );

    expect(html).toContain('SYN-1');
    expect(html).toContain('Completed');
    expect(html).toContain('Standard');
    expect(html).toContain('3 min');
    expect(html).toContain('Final');
    expect(html).toContain('0 flags');

    expect(html).toContain('SYN-2');
    expect(html).toContain('In progress');
    expect(html).toContain('Expedited');
    expect(html).toContain('0 min');
    expect(html).toContain('Observed');
    expect(html).toContain('FLAG_ALPHA');
    expect(html).toContain('FLAG_BETA');
    expect(html).toContain('FLAG_GAMMA');
  });
});

describe('CaseDetailView', () => {
  it('shows unavailable state on /cases/[caseId] until integration', () => {
    const html = renderToStaticMarkup(
      createElement(CaseDetailView, {
        state: { status: 'unavailable', caseId: 'SYN-1' },
      }),
    );

    expect(html).toContain('Case SYN-1');
    expect(html).toContain('Case data unavailable');
    expect(html).toContain('href="/cases"');
    expect(html).toContain('href="/imports"');
  });

  it('renders synthetic fixture detail with IST times, durations, longest wait, and evidence IDs', () => {
    const html = renderToStaticMarkup(
      createElement(CaseDetailView, {
        state: {
          status: 'ready',
          caseData: syntheticSnapshot.cases[0],
          expectedPath: ['Request'],
        },
      }),
    );

    expect(html).toContain('Case SYN-1');
    expect(html).toContain('Observed Path');
    expect(html).toContain('Expected Path');
    expect(html).toContain('Complete');
    expect(html).toContain('10:01:00 IST');
    expect(html).toContain('10:03:00 IST');
    expect(html).toContain('1 min');
    expect(html).toContain('2 min');
    expect(html).toContain('SYN-E1');
    expect(html).toContain('SYN-E2');
    expect(html).not.toContain('Missing evidence');
  });

  it('preserves supplied activity order, keeps 0 distinct from null, and labels missing evidence', () => {
    const orderedEdgeCase: CaseResult = {
      caseId: 'SYN-ORDER',
      path: ['Second Step', 'First Step'],
      completedPath: [],
      activities: [
        {
          key: 'STEP-B',
          name: 'Second Step',
          startMs: Date.UTC(2026, 0, 1, 6, 0),
          endMs: null,
          waitMin: 0,
          processMin: null,
          startEventId: 'EV-B1',
          endEventId: null,
          flags: ['OPEN_STEP'],
        },
        {
          key: 'STEP-A',
          name: 'First Step',
          startMs: 0,
          endMs: Date.UTC(2026, 0, 1, 5, 0),
          waitMin: null,
          processMin: 0,
          startEventId: null,
          endEventId: 'EV-A2',
          flags: [],
        },
      ],
      status: 'Unknown',
      elapsedMin: 0,
      elapsedKind: 'unknown',
      longestWait: null,
      route: 'Custom',
      flags: ['OUT_OF_ORDER'],
      evidenceIds: [],
      dataQuality: 'partial',
    };

    const html = renderToStaticMarkup(
      createElement(CaseDetailView, {
        state: { status: 'ready', caseData: orderedEdgeCase },
      }),
    );

    // Supplied activity order STEP-B before STEP-A must be preserved
    expect(html.indexOf('STEP-B')).toBeLessThan(html.indexOf('STEP-A'));
    // Zero duration and zero epoch timestamp remain distinct from null ("Unknown")
    expect(html).toContain('0 min');
    expect(html).toContain('05:30:00 IST');
    expect(html).toContain('Unknown');
    expect(html).toContain('Partial');
    // Missing start/end event IDs and empty case evidenceIds are clearly labeled
    expect(html).toContain('EV-B1');
    expect(html).toContain('EV-A2');
    expect(html).toContain('Missing evidence');
    // Expected path omitted when not supplied
    expect(html).not.toContain('Expected Path');
  });
});
