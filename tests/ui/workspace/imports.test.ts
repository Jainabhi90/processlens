import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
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
  validateWorkbookFileSelection,
  type ImportValidationReportData,
} from '../../../src/components/workspace/imports';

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
  it('uses only repo-verified scenario choices by default and disables import while pending', () => {
    expect(DEFAULT_IMPORT_SCENARIO_OPTIONS).toEqual([
      { value: 'procurement', label: 'Procurement' },
    ]);

    const html = renderToStaticMarkup(
      createElement(WorkbookImportForm, {
        maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
      }),
    );

    expect(html).toContain('<select');
    expect(html).toContain('value="procurement"');
    expect(html).toContain('Procurement');
    expect(html).toContain('type="file"');
    expect(html).toContain('accept=".xlsx');
    expect(html).not.toContain('multiple');
    expect(html).toContain('Max size: 10 MB');
    expect(html).toContain('Import service is pending');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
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
    expect(html).toContain('Synthetic benchmark rule set');
    expect(html).toContain('Max size: 5 MB');
    expect(html).toContain('Run benchmark import');
  });
});

describe('ImportValidationReport and ImportsWorkspaceView', () => {
  it('renders an honest initial empty state on /imports', () => {
    const html = renderToStaticMarkup(createElement(ImportsWorkspaceView));

    expect(html).toContain('Imports');
    expect(html).toContain('Import service pending');
    expect(html).toContain('No validation report yet');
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
