import { describe, expect, it } from 'vitest';
import { inspectAndExtractArchive } from '../../../src/core/ingestion/archive';
import type { ParseOptions } from '../../../src/contracts/handoff';

const defaultOptions: ParseOptions = {
  datasetId: 'test-dataset',
  scenario: 'procurement',
  maxUploadBytes: 10 * 1024 * 1024,
  maxEventRows: 50000,
  maxExpandedBytes: 100 * 1024 * 1024,
  maxArchiveEntries: 2000,
};

describe('Archive Security & Resource Limits (ING-01)', () => {
  it('rejects files with invalid magic bytes (non-XLSX / non-ZIP)', async () => {
    const fakeBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04]);
    const res = await inspectAndExtractArchive(fakeBytes, defaultOptions);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('UNSUPPORTED_FORMAT');
    }
  });

  it('rejects files smaller than 4 bytes', async () => {
    const tinyBytes = new Uint8Array([0x50, 0x4b]);
    const res = await inspectAndExtractArchive(tinyBytes, defaultOptions);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('MALFORMED_ARCHIVE');
    }
  });

  it('rejects uploads exceeding maxUploadBytes', async () => {
    const bytes = new Uint8Array(100);
    const lowLimitOptions: ParseOptions = {
      ...defaultOptions,
      maxUploadBytes: 50,
    };
    const res = await inspectAndExtractArchive(bytes, lowLimitOptions);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('OVERSIZED_FILE');
    }
  });

  it('rejects corrupt zip data starting with PK magic bytes but invalid structure', async () => {
    const corruptZip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe, 0x00, 0x00]);
    const res = await inspectAndExtractArchive(corruptZip, defaultOptions);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(['MALFORMED_ARCHIVE', 'ZIP_ERROR']).toContain(res.code);
    }
  });
});
