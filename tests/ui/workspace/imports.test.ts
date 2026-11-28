import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
  ImportValidationReport,
  ImportsWorkspaceView,
  WorkbookImportForm,
  formatByteSize,
  formatImportCount,
  formatImportRow,
  formatImportText,
  importResultToReportData,
  uploadWorkbookToApi,
  validateWorkbookFileSelection,
  type ImportValidationReportData,
} from '../../../src/components/workspace/imports';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe('workbook file validation and formatters', () => {
  it('accepts a single .xlsx filename within the upload limit', () => {
    expect(
      validateWorkbookFileSelection(
        { name: 'procurement-log.xlsx', size: 2048 },
        { maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES },
      ),
    ).toEqual({ valid: true, error: null });

    expect(
      validateWorkbookFileSelection({ name: 'UPPERCASE.XLSX', size: 512 }),
    ).toEqual({ valid: true, error: null });
  });

  it('rejects unsupported extensions and oversized files with clear messages', () => {
    const csvResult = validateWorkbookFileSelection({
      name: 'events.csv',
      size: 1024,
    });
    expect(csvResult.valid).toBe(false);
    expect(csvResult.error).toContain('.csv');
    expect(csvResult.error).toContain('.xlsx');

    const xlsmResult = validateWorkbookFileSelection({
      name: 'macros.xlsm',
      size: 1024,
    });
    expect(xlsmResult.valid).toBe(false);
    expect(xlsmResult.error).toContain('.xlsm');

    const missingExt = validateWorkbookFileSelection({
      name: 'workbook',
      size: 1024,
    });
    expect(missingExt.valid).toBe(false);
    expect(missingExt.error).toContain('missing .xlsx extension');

    const dotOnly = validateWorkbookFileSelection({
      name: '.xlsx',
      size: 1024,
    });
    expect(dotOnly.valid).toBe(false);

    const oversized = validateWorkbookFileSelection(
      { name: 'large.xlsx', size: DEFAULT_MAX_UPLOAD_BYTES + 1 },
      { maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES },
    );
    expect(oversized.valid).toBe(false);
    expect(oversized.error).toContain('10 MB');
  });

  it('formats zero as 0 and unavailable values as Unknown', () => {
    expect(formatImportCount(0)).toBe('0');
    expect(formatImportCount(-0)).toBe('0');
    expect(formatImportCount(null)).toBe('Unknown');
    expect(formatImportCount(undefined)).toBe('Unknown');
    expect(formatImportRow(0)).toBe('0');
    expect(formatImportRow(null)).toBe('Unknown');
    expect(formatImportText('')).toBe('Unknown');
    expect(formatImportText(null)).toBe('Unknown');
    expect(formatByteSize(10 * 1024 * 1024)).toBe('10 MB');
  });
});

describe('WorkbookImportForm', () => {
  it('uses all canonical scenario choices by default and disables import while pending', () => {
    expect(DEFAULT_IMPORT_SCENARIO_OPTIONS).toEqual([
      { value: 'procurement', label: 'Procurement' },
      { value: 'client-delivery', label: 'Client Delivery' },
      { value: 'it-incident', label: 'IT Incident' },
      { value: 'onboarding', label: 'Onboarding' },
    ]);

    const html = renderToStaticMarkup(
      createElement(WorkbookImportForm, {
        maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
      }),
    );

    expect(html).toContain('<select');
    expect(html).toContain('value="procurement"');
    expect(html).toContain('value="client-delivery"');
    expect(html).toContain('value="it-incident"');
    expect(html).toContain('value="onboarding"');
    expect(html).toContain('type="file"');
    expect(html).toContain('accept=".xlsx');
    expect(html).not.toContain('multiple');
    expect(html).toContain('Max size: 10 MB');
    expect(html).toContain('The workspace connection is unavailable');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });

  it('prevents double submission while an upload is in progress', () => {
    const html = renderToStaticMarkup(
      createElement(WorkbookImportForm, {
        serviceReady: true,
        isSubmitting: true,
        maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
      }),
    );

    expect(html).toContain('Analyzing your workbook…');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).toMatch(/<select[^>]*disabled/);
  });

  it('supports custom scenario options and limits for Benchmark Lab reuse', () => {
    const html = renderToStaticMarkup(
      createElement(WorkbookImportForm, {
        title: 'Benchmark Workbook Input',
        scenarioOptions: [
          {
            value: 'procurement',
            label: 'Procurement Baseline',
            description: 'Synthetic benchmark rule set',
          },
        ],
        maxUploadBytes: 5 * 1024 * 1024,
        submitLabel: 'Run benchmark import',
      }),
    );

    expect(html).toContain('Benchmark Workbook Input');
    expect(html).toContain('Procurement Baseline');
    expect(html).toContain('Choose the rules that apply to your process.');
    expect(html).toContain('Max size: 5 MB');
    expect(html).toContain('Run benchmark import');
  });
});

describe('ImportValidationReport and ImportsWorkspaceView', () => {
  it('renders an honest initial empty state while checking import service on /imports', () => {
    const html = renderToStaticMarkup(createElement(ImportsWorkspaceView));

    expect(html).toContain('Analyze your process');
    expect(html).toContain('Checking the workspace connection…');
    expect(html).toContain('Download template');
    expect(html).not.toContain('No validation report yet');
    expect(html.indexOf('Import your workbook')).toBeLessThan(html.indexOf('Need a workbook to start?'));
    expect(html).toContain('Import &amp; analyze');
  });

  it('renders prepared status, zero/unknown counts, and sheet/row/reason issues', () => {
    const syntheticReport: ImportValidationReportData = {
      status: 'invalid',
      fileName: 'synthetic-import.xlsx',
      scenario: 'procurement',
      counts: {
        totalRows: 120,
        validRows: 0,
        warnings: 1,
        errors: null,
      },
      issues: [
        {
          id: 'iss-1',
          sheet: 'Events',
          row: 14,
          severity: 'error',
          code: 'MISSING_ACTIVITY',
          reason: 'Activity cell is blank on synthetic event row.',
        },
        {
          id: 'iss-2',
          sheet: 'Cases',
          row: null,
          severity: 'warning',
          reason: 'Header metadata note with unknown row.',
        },
        {
          id: 'iss-3',
          sheet: 'SOP',
          row: 0,
          severity: 'warning',
          reason: 'Synthetic zero-row check.',
        },
      ],
    };

    const html = renderToStaticMarkup(
      createElement(ImportValidationReport, { report: syntheticReport }),
    );

    expect(html).toContain('Invalid');
    expect(html).toContain('synthetic-import.xlsx');
    expect(html).toContain('120');
    expect(html).toContain('>0<');
    expect(html).toContain('Unknown');
    expect(html).toContain('Events');
    expect(html).toContain('14');
    expect(html).toContain('MISSING_ACTIVITY');
    expect(html).toContain('Activity cell is blank on synthetic event row.');
    expect(html).toContain('Cases');
    expect(html).toContain('SOP');
  });

  it('renders a distinct Partial badge for usable partial imports while keeping Invalid for rejected input', () => {
    const partialHtml = renderToStaticMarkup(
      createElement(ImportValidationReport, {
        report: {
          status: 'partial',
          fileName: 'synthetic-partial.xlsx',
          scenario: 'procurement',
          counts: {
            totalRows: 100,
            validRows: 98,
            warnings: 0,
            errors: null,
          },
          issues: [
            {
              id: 'part-1',
              sheet: 'Cases',
              row: 12,
              severity: 'warning',
              reason: 'Optional attribute missing on partial import.',
            },
          ],
        },
      }),
    );

    expect(partialHtml).toContain('Partial');
    expect(partialHtml).not.toContain('>Invalid<');
    expect(partialHtml).toContain('>0<');
    expect(partialHtml).toContain('Unknown');

    const invalidHtml = renderToStaticMarkup(
      createElement(ImportValidationReport, {
        report: {
          status: 'invalid',
          fileName: 'synthetic-rejected.xlsx',
          scenario: 'procurement',
          counts: {
            totalRows: 10,
            validRows: 0,
            warnings: 0,
            errors: 2,
          },
          issues: [],
        },
      }),
    );

    expect(invalidHtml).toContain('Invalid');
    expect(invalidHtml).not.toContain('>Partial<');
  });

  it('renders loading and error states cleanly', () => {
    const loadingHtml = renderToStaticMarkup(
      createElement(ImportValidationReport, {
        report: null,
        isLoading: true,
      }),
    );
    expect(loadingHtml).toContain('role="status"');

    const errorHtml = renderToStaticMarkup(
      createElement(ImportValidationReport, {
        report: null,
        error: {
          code: 'PARSE_FAILED',
          message: 'Workbook could not be validated.',
        },
      }),
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Error: PARSE_FAILED');
    expect(errorHtml).toContain('Workbook could not be validated.');
  });
});

describe('uploadWorkbookToApi', () => {
  it('sends canonical multipart file and scenario and handles 201 ready/partial', async () => {
    const file = new File(['xlsx-bytes'], 'valid.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        data: {
          datasetId: 'ds-new-1',
          status: 'partial',
          counts: {
            rawEvents: 10,
            accepted: 8,
            ignored: 1,
            quarantined: 1,
            cases: 2,
          },
          issues: [
            {
              code: 'QUARANTINED_EVENT',
              severity: 'warning',
              sheet: 'Event_Log',
              row: 7,
              caseId: 'CASE-1',
              eventIds: ['EV-7'],
              message: 'Missing timestamp on event row.',
            },
          ],
        },
        meta: { datasetId: 'ds-new-1', schemaVersion: '2', engineVersion: '0.2.0' },
      }),
    });

    const outcome = await uploadWorkbookToApi(
      { scenario: 'procurement', file },
      mockFetch as unknown as typeof fetch,
    );

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const sentForm = init.body as FormData;
    expect([...sentForm.keys()].sort()).toEqual(['file', 'scenario']);
    expect(sentForm.get('scenario')).toBe('procurement');

    expect(outcome.kind).toBe('accepted');
    if (outcome.kind === 'accepted') {
      expect(outcome.report.datasetId).toBe('ds-new-1');
      expect(outcome.report.status).toBe('partial');
      expect(outcome.report.counts.rawEvents).toBe(10);
      expect(outcome.report.counts.accepted).toBe(8);
      expect(outcome.report.counts.ignored).toBe(1);
      expect(outcome.report.counts.quarantined).toBe(1);
      expect(outcome.report.counts.cases).toBe(2);

      const html = renderToStaticMarkup(
        createElement(ImportValidationReport, { report: outcome.report }),
      );
      expect(html).toContain('Partial');
      expect(html).toContain('Raw Events');
      expect(html).toContain('Quarantined');
      expect(html).toContain('Event_Log');
      expect(html).toContain('Missing timestamp on event row.');
    }
  });

  it('renders 422 rejected ImportResult details without selecting a dataset', async () => {
    const file = new File(['bad'], 'malformed.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        error: {
          code: 'INVALID_WORKBOOK',
          message: 'Workbook validation failed.',
          details: {
            datasetId: null,
            status: 'rejected',
            counts: {
              rawEvents: 2,
              accepted: 0,
              ignored: 0,
              quarantined: 2,
              cases: 1,
            },
            issues: [
              {
                code: 'UNSUPPORTED_POLICY',
                severity: 'fatal',
                sheet: 'Policies',
                row: 2,
                caseId: null,
                eventIds: [],
                message: 'Unsupported policy P99.',
              },
            ],
          },
        },
      }),
    });

    const outcome = await uploadWorkbookToApi(
      { scenario: 'client-delivery', file },
      mockFetch as unknown as typeof fetch,
    );

    expect(outcome.kind).toBe('rejected');
    if (outcome.kind === 'rejected') {
      expect(outcome.report.datasetId).toBeNull();
      expect(outcome.report.status).toBe('rejected');
      const html = renderToStaticMarkup(
        createElement(ImportValidationReport, { report: outcome.report }),
      );
      expect(html).toContain('Rejected');
      expect(html).toContain('Policies');
      expect(html).toContain('Unsupported policy P99.');
    }
  });

  it('handles 400, 413, and sanitized 500 error responses cleanly', async () => {
    const file = new File(['x'], 'test.xlsx');

    const res400 = await uploadWorkbookToApi(
      { scenario: 'procurement', file },
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: { code: 'MALFORMED_REQUEST', message: 'Provide one workbook and a supported scenario.' },
        }),
      }) as unknown as typeof fetch,
    );
    expect(res400).toEqual({
      kind: 'error',
      httpStatus: 400,
      code: 'MALFORMED_REQUEST',
      message: 'Provide one workbook and a supported scenario.',
    });

    const res413 = await uploadWorkbookToApi(
      { scenario: 'procurement', file },
      vi.fn().mockResolvedValue({
        ok: false,
        status: 413,
        json: async () => ({
          error: { code: 'PAYLOAD_TOO_LARGE', message: 'Upload exceeds size limit.' },
        }),
      }) as unknown as typeof fetch,
    );
    expect(res413).toEqual({
      kind: 'error',
      httpStatus: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Upload exceeds size limit.',
    });

    const res500 = await uploadWorkbookToApi(
      { scenario: 'procurement', file },
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({
          error: { code: 'INTERNAL_FAILURE', message: 'Error: SQLITE_CANTOPEN\n    at /src/server/db.ts:12' },
        }),
      }) as unknown as typeof fetch,
    );
    expect(res500).toEqual({
      kind: 'error',
      httpStatus: 500,
      code: 'INTERNAL_FAILURE',
      message: 'Import service encountered an internal error. Please try again.',
    });
    expect(importResultToReportData).toBeTypeOf('function');
  });
});
