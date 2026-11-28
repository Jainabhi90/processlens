import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { escapeCsvField, serializeBenchmarkCsv, type BenchmarkExport } from '../../src/core/benchmark';
import { ingestWorkbook } from '../../src/core/ingestion';

describe('Q6 Product Acceptance: Formula Injection, Boundary Defense & Zero Fixture Leakage', () => {
  it('neutralizes all formula-leading strings and control characters in CSV serialization', () => {
    // Formula triggers
    const dangerousPrefixes = ['=', '+', '-', '@', '\t', '\r', ' =', '  +'];
    for (const prefix of dangerousPrefixes) {
      const field = `${prefix}SUM(1,2)`;
      const escaped = escapeCsvField(field);
      // Either starts with ' or starts with " followed by ' (when enclosed in quotes due to whitespace or commas)
      const isNeutralized = escaped.startsWith("'") || escaped.startsWith(`"'`);
      expect(isNeutralized).toBe(true);
    }

    // Negative numeric-looking strings like "-123" must be neutralized as text
    expect(escapeCsvField('-123')).toBe("'-123");
    expect(escapeCsvField('-0')).toBe("'-0");
    expect(escapeCsvField('+447911123456')).toBe("'+447911123456");

    // Pure numbers must NOT be escaped with quotes or single ticks
    expect(escapeCsvField(-123)).toBe('-123');
    expect(escapeCsvField(0)).toBe('0');
    expect(escapeCsvField(42.5)).toBe('42.5');

    // Null or undefined must produce empty strings
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(undefined)).toBe('');

    // End-to-end benchmark CSV serialization with formula injection attempts
    const maliciousExport: BenchmarkExport = {
      metadata: {
        datasetId: 'malicious-ds',
        schemaVersion: '2',
        engineVersion: '0.2.0',
        inputHash: 'input-hash-malicious',
        timingPolicy: 'P1:pair_step_instance;P2:wait_opened_at_and_prior_completion',
        filter: {},
      },
      rows: [
        {
          dataset_id: 'malicious-ds',
          case_id: '=cmd|’ /C calc’!A0',
          case_status: 'Completed',
          ordered_path: ['Start', 'Approve'],
          completed_path: ['Start', 'Approve'],
          elapsed_min: 10,
          elapsed_kind: 'final',
          longest_wait_activity: '@malicious_func()',
          longest_wait_min: 5,
          longest_wait_step: '1',
          route: '+cmd|’ /C calc’!A0',
          deviation_flags: ['STANDARD_PATH'],
          evidence_ids: ['-123', '=HYPERLINK("http://evil.com")'],
          data_quality: 'complete',
        },
      ],
    };

    const serializedCsv = serializeBenchmarkCsv(maliciousExport);
    expect(serializedCsv).toContain("'=cmd|’ /C calc’!A0");
    expect(serializedCsv).toContain("'@malicious_func()");
    expect(serializedCsv).toContain("'+cmd|’ /C calc’!A0");
    expect(serializedCsv).not.toMatch(/^=cmd/m);
  });

  it('safely rejects corrupt, non-Excel or empty files without process crash', async () => {
    const corruptBuffer = Buffer.from('NOT_A_VALID_ZIP_OR_EXCEL_STREAM');
    const options = {
      datasetId: 'corrupt-test',
      scenario: 'procurement' as const,
      maxUploadBytes: 10 * 1024 * 1024,
      maxEventRows: 50000,
      maxExpandedBytes: 100 * 1024 * 1024,
      maxArchiveEntries: 2000,
    };

    const result = await ingestWorkbook(corruptBuffer, options);
    expect(result.report.status).toBe('rejected');
    expect(result.report.issues.some((i) => i.severity === 'fatal')).toBe(true);
    expect(result.dataset).toBeNull();
  });

  it('enforces strict architectural boundary: zero runtime code imports of tests/ or src/fixtures/ in src/', () => {
    const srcDir = path.resolve('src');

    function collectSourceFiles(dir: string): string[] {
      const files: string[] = [];
      for (const entry of readdirSync(dir)) {
        const fullPath = path.join(dir, entry);
        const stat = statSync(fullPath);
        if (stat.isDirectory()) {
          files.push(...collectSourceFiles(fullPath));
        } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
          files.push(fullPath);
        }
      }
      return files;
    }

    const srcFiles = collectSourceFiles(srcDir);
    expect(srcFiles.length).toBeGreaterThan(20);

    const violations: { file: string; line: string }[] = [];

    for (const filePath of srcFiles) {
      if (filePath.includes(path.join('src', 'fixtures'))) continue;

      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        // Ignore comments
        if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) continue;

        if (
          (trimmed.includes('from') || trimmed.includes('import(') || trimmed.includes('require(')) &&
          (trimmed.includes('fixtures/') || trimmed.includes('../fixtures') || trimmed.includes('/fixtures'))
        ) {
          violations.push({ file: path.relative(srcDir, filePath), line: trimmed });
        }
        if (
          (trimmed.includes('from') || trimmed.includes('import(') || trimmed.includes('require(')) &&
          (trimmed.includes('tests/') || trimmed.includes('../tests'))
        ) {
          violations.push({ file: path.relative(srcDir, filePath), line: trimmed });
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
