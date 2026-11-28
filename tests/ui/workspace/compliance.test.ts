import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ComplianceView,
  formatComplianceCount,
  formatEvidenceCompleteness,
  formatFindingStatus,
  type CompliancePreparedData,
} from '../../../src/components/workspace/compliance';

describe('compliance formatters', () => {
  it('displays zero as 0 and missing values as Unknown', () => {
    expect(formatComplianceCount(0)).toBe('0');
    expect(formatComplianceCount(-0)).toBe('0');
    expect(formatComplianceCount(null)).toBe('Unknown');
    expect(formatComplianceCount(undefined)).toBe('Unknown');

    expect(formatFindingStatus('pending').label).toBe('Pending');
    expect(formatFindingStatus('final').label).toBe('Final');
    expect(formatFindingStatus(null).label).toBe('Unknown');

    expect(formatEvidenceCompleteness('complete').label).toBe(
      'Complete evidence',
    );
    expect(formatEvidenceCompleteness('partial').label).toBe(
      'Partial evidence',
    );
    expect(formatEvidenceCompleteness(null).label).toBe('Evidence: Unknown');
  });
});

describe('ComplianceView', () => {
  it('renders an honest empty state on /compliance linking to /imports', () => {
    const html = renderToStaticMarkup(
      createElement(ComplianceView, { state: { status: 'empty' } }),
    );

    expect(html).toContain('Compliance');
    expect(html).toContain('No compliance findings yet');
    expect(html).toContain('href="/imports"');
    expect(html).toContain('Go to Imports');
    expect(html).not.toContain('<input');
  });

  it('renders all five categories, zero vs Unknown counts/denominators, multiple flags per case, pending/final, and case drilldown links', () => {
    const data: CompliancePreparedData = {
      datasetLabel: 'Synthetic compliance verification',
      totalFindings: 3,
      totalCasesDenominator: 50,
      categories: {
        mandatory_gaps: { count: 1, denominator: 50 },
        unauthorized_routes: { count: 0, denominator: 50 },
        review_rework: { count: 1, denominator: 50 },
        incomplete_cases: { count: 1, denominator: 50 },
        evidence_gaps: { count: null, denominator: null },
      },
      findings: [
        {
          id: 'F-1',
          caseId: 'SYN-MULTI-1',
          category: 'mandatory_gaps',
          code: 'MANDATORY_OMISSION',
          message: 'Mandatory review event missing.',
          findingStatus: 'final',
          evidenceCompleteness: 'complete',
          flags: ['FLAG_ONE', 'FLAG_TWO'],
          evidenceIds: ['EV-10'],
          limitations: [],
        },
        {
          id: 'F-2',
          caseId: 'SYN-MULTI-1',
          category: 'review_rework',
          code: 'REWORK_DETECTED',
          message: 'Review repeated twice.',
          findingStatus: 'final',
          evidenceCompleteness: 'complete',
          flags: ['FLAG_THREE'],
          evidenceIds: ['EV-11'],
          limitations: [],
        },
        {
          id: 'F-3',
          caseId: 'SYN-INC-2',
          category: 'incomplete_cases',
          code: 'INCOMPLETE_CASE',
          message: 'Case remains open.',
          findingStatus: 'pending',
          evidenceCompleteness: 'partial',
          flags: ['OPEN_CASE'],
          evidenceIds: [],
          limitations: ['Terminal event absent.'],
        },
      ],
    };

    const html = renderToStaticMarkup(
      createElement(ComplianceView, { state: { status: 'ready', data } }),
    );

    // Five categories
    expect(html).toContain('Mandatory gaps');
    expect(html).toContain('Unauthorized routes');
    expect(html).toContain('Review / rework');
    expect(html).toContain('Incomplete cases');
    expect(html).toContain('Evidence gaps');

    // Zero and Unknown counts/denominators
    expect(html).toContain('>0<');
    expect(html).toContain('Denominator: 50 cases');
    expect(html).toContain('Denominator: Unknown cases');

    // Multiple flags and multiple findings kept visible for SYN-MULTI-1
    expect(html).toContain('FLAG_ONE');
    expect(html).toContain('FLAG_TWO');
    expect(html).toContain('FLAG_THREE');
    expect(html).toContain('href="/cases/SYN-MULTI-1"');
    expect(html).toContain('href="/cases/SYN-INC-2"');

    // Pending/final & complete/partial evidence labels + missing evidence
    expect(html).toContain('Final');
    expect(html).toContain('Pending');
    expect(html).toContain('Complete evidence');
    expect(html).toContain('Partial evidence');
    expect(html).toContain('Missing evidence');
    expect(html).toContain('EV-10');
    expect(html).toContain('Terminal event absent.');
  });

  it('renders loading and error states cleanly', () => {
    const loadingHtml = renderToStaticMarkup(
      createElement(ComplianceView, { state: { status: 'loading' } }),
    );
    expect(loadingHtml).toContain('role="status"');

    const errorHtml = renderToStaticMarkup(
      createElement(ComplianceView, {
        state: {
          status: 'error',
          code: 'COMPLIANCE_UNAVAILABLE',
          message: 'Could not read compliance findings.',
        },
      }),
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Error: COMPLIANCE_UNAVAILABLE');
  });
});
