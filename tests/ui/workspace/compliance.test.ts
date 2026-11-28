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
          datasetId: 'ds-compliance-test',
          kind: 'observation',
          value: null,
          sampleSize: 1,
          method: 'Compare observed evidence with applicable SOP controls.',
          filter: {},
          recommendation: 'Inspect the linked source evidence.',
          quality: 'complete',
          caseIds: ['SYN-MULTI-1', 'SYN-SECOND-3'],
          category: 'mandatory_gaps',
          ruleIds: ['MANDATORY_OMISSION'],
          title: 'Mandatory review event missing.',
          findingStatus: 'final',
          evidenceCompleteness: 'complete',
          flags: ['FLAG_ONE', 'FLAG_TWO'],
          eventIds: ['EV-10'],
          limitations: [],
        },
        {
          id: 'F-2',
          datasetId: 'ds-compliance-test',
          kind: 'observation',
          value: null,
          sampleSize: 1,
          method: 'Compare observed evidence with applicable SOP controls.',
          filter: {},
          recommendation: 'Inspect the linked source evidence.',
          quality: 'complete',
          caseIds: ['SYN-MULTI-1'],
          category: 'review_rework',
          ruleIds: ['REWORK_DETECTED'],
          title: 'Review repeated twice.',
          findingStatus: 'final',
          evidenceCompleteness: 'complete',
          flags: ['FLAG_THREE'],
          eventIds: ['EV-11'],
          limitations: [],
        },
        {
          id: 'F-3',
          datasetId: 'ds-compliance-test',
          kind: 'observation',
          value: null,
          sampleSize: 1,
          method: 'Compare observed evidence with applicable SOP controls.',
          filter: {},
          recommendation: 'Inspect the linked source evidence.',
          quality: 'partial',
          caseIds: ['SYN-INC-2'],
          category: 'incomplete_cases',
          ruleIds: ['INCOMPLETE_CASE'],
          title: 'Case remains open.',
          findingStatus: 'pending',
          evidenceCompleteness: 'partial',
          flags: ['OPEN_CASE'],
          eventIds: [],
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
    expect(html).toContain('href="/cases/SYN-SECOND-3"');
    expect(html).toContain('Mandatory review event missing.');
    expect(html).toContain('MANDATORY_OMISSION');
    expect(html).toContain('Compare observed evidence with applicable SOP controls.');
    expect(html).not.toContain('/cases/undefined');

    // Pending/final & complete/partial evidence labels + missing evidence
    expect(html).toContain('Final');
    expect(html).toContain('Pending');
    expect(html).toContain('Complete evidence');
    expect(html).toContain('Partial evidence');
    expect(html).toContain('Missing evidence');
    expect(html).toContain('EV-10');
    expect(html).toContain('Terminal event absent.');
  });

  it('keeps findings with no case references honest', () => {
    const html = renderToStaticMarkup(createElement(ComplianceView, {
      state: { status: 'ready', data: { categories: {}, findings: [{
        id: 'dataset-finding', datasetId: 'ds-empty', kind: 'observation',
        title: 'Dataset evidence is unavailable', value: null, sampleSize: 0,
        method: 'Inspect retained import health.', filter: {}, caseIds: [],
        eventIds: [], ruleIds: [], limitations: ['No case evidence retained.'],
        recommendation: 'Check the import report.', quality: 'unknown',
        category: 'evidence_gaps', findingStatus: null, evidenceCompleteness: null,
      }] } },
    }));
    expect(html).toContain('No case references');
    expect(html).toContain('Dataset evidence is unavailable');
    expect(html).not.toContain('href="/cases/');
    expect(html).not.toContain('undefined');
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
