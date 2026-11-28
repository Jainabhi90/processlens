/**
 * Archive security and decompression bounds for ProcessLens.
 *
 * Requirements:
 * - XLSX only (ZIP PK\x03\x04 header validation).
 * - Maximum upload size check (default 10 MB).
 * - Safe streaming archive extraction using yauzl (lazyEntries).
 * - Reject encrypted workbooks.
 * - Reject macro-enabled content (vbaProject.bin, macroEnabled content types).
 * - Guard against decompression bombs (entry count and cumulative byte limits).
 * - SHA-256 source identity calculation.
 * - Never extract to filesystem.
 */

import crypto from 'node:crypto';
import yauzl from 'yauzl';
import type { ParseOptions } from '../../contracts/handoff';

export type ArchiveSecurityResult =
  | {
      success: true;
      inputHash: string;
      entries: Map<string, string>;
      hasExternalLinks: boolean;
      hasFormulaCells: boolean;
    }
  | {
      success: false;
      error: string;
      code: string;
    };

const ZIP_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export async function inspectAndExtractArchive(
  bytes: Uint8Array,
  options: Readonly<ParseOptions>
): Promise<ArchiveSecurityResult> {
  const maxUploadBytes = options.maxUploadBytes || 10 * 1024 * 1024;
  const maxExpandedBytes = options.maxExpandedBytes || 100 * 1024 * 1024;
  const maxArchiveEntries = options.maxArchiveEntries || 2000;

  // 1. Upload size check
  if (bytes.byteLength > maxUploadBytes) {
    return {
      success: false,
      code: 'OVERSIZED_FILE',
      error: `File size ${bytes.byteLength} exceeds maximum allowed size of ${maxUploadBytes} bytes.`,
    };
  }

  if (bytes.byteLength < 4) {
    return {
      success: false,
      code: 'MALFORMED_ARCHIVE',
      error: 'File is too small to be a valid XLSX document.',
    };
  }

  // 2. Magic byte check (PK\x03\x04)
  const magic = Buffer.from(bytes.buffer, bytes.byteOffset, 4);
  if (!magic.equals(ZIP_HEADER)) {
    return {
      success: false,
      code: 'UNSUPPORTED_FORMAT',
      error: 'Only valid .xlsx (ZIP) workbooks are supported. Magic header mismatch.',
    };
  }

  // 3. Compute SHA-256 input hash
  const inputHash = crypto.createHash('sha256').update(bytes).digest('hex');

  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return new Promise((resolve) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zipfile) => {
      if (err || !zipfile) {
        return resolve({
          success: false,
          code: 'MALFORMED_ARCHIVE',
          error: `Corrupt or malformed XLSX archive: ${err ? err.message : 'Unknown error'}`,
        });
      }

      const entries = new Map<string, string>();
      let totalExpandedBytes = 0;
      let entryCount = 0;
      let hasExternalLinks = false;
      let hasFormulaCells = false;
      let aborted = false;

      const abort = (code: string, error: string) => {
        if (!aborted) {
          aborted = true;
          zipfile.close();
          resolve({ success: false, code, error });
        }
      };

      zipfile.readEntry();

      zipfile.on('entry', (entry: yauzl.Entry) => {
        if (aborted) return;

        entryCount++;
        if (entryCount > maxArchiveEntries) {
          return abort(
            'ARCHIVE_ENTRY_LIMIT',
            `Archive entry count exceeded safe limit (${entryCount} > ${maxArchiveEntries}).`
          );
        }

        // Encryption check: bit 0 of general purpose bit flag indicates encryption
        if ((entry.generalPurposeBitFlag & 0x1) !== 0) {
          return abort('ENCRYPTED_WORKBOOK', 'Encrypted or password-protected workbooks are not supported.');
        }

        // Macro check
        const normalizedName = entry.fileName.toLowerCase().replace(/\\/g, '/');
        if (
          normalizedName.includes('vbaproject.bin') ||
          normalizedName.includes('vbaProjectSignature.bin') ||
          normalizedName.endsWith('.bin') ||
          normalizedName.endsWith('.xlsm')
        ) {
          return abort('MACRO_ENABLED', 'Macro-enabled workbooks (.xlsm / VBA) are strictly prohibited.');
        }

        // External link check
        if (normalizedName.includes('externallink') || normalizedName.includes('externalreferences')) {
          hasExternalLinks = true;
        }

        // Track declared uncompressed size
        if (entry.uncompressedSize > 0) {
          totalExpandedBytes += entry.uncompressedSize;
          if (totalExpandedBytes > maxExpandedBytes) {
            return abort(
              'EXPANSION_LIMIT_EXCEEDED',
              `Total decompressed size exceeded safety limit (${totalExpandedBytes} > ${maxExpandedBytes} bytes).`
            );
          }
        }

        // Only read XML / rels files necessary for spreadsheet processing
        const isSpreadsheetFile =
          normalizedName.endsWith('.xml') ||
          normalizedName.endsWith('.rels');

        if (!isSpreadsheetFile) {
          // Skip unnecessary non-XML entries without failing
          zipfile.readEntry();
          return;
        }

        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (aborted) return;
          if (streamErr || !readStream) {
            return abort('MALFORMED_ENTRY', `Failed reading entry: ${entry.fileName}`);
          }

          const chunks: Buffer[] = [];
          let currentEntryBytes = 0;

          readStream.on('data', (chunk: Buffer) => {
            if (aborted) return;
            currentEntryBytes += chunk.length;
            if (currentEntryBytes > (entry.uncompressedSize + 4096) || currentEntryBytes > maxExpandedBytes) {
              return abort(
                'DECOMPRESSION_BOMB',
                `Decompression bomb detected in entry: ${entry.fileName}`
              );
            }
            chunks.push(chunk);
          });

          readStream.on('end', () => {
            if (aborted) return;
            const content = Buffer.concat(chunks).toString('utf8');

            // Macro check in [Content_Types].xml
            if (normalizedName === '[content_types].xml') {
              if (content.includes('macroEnabled') || content.includes('vbaProject')) {
                return abort('MACRO_ENABLED', 'Workbook declares macro-enabled content types.');
              }
            }

            // Formula detection in worksheet XML
            if (normalizedName.startsWith('xl/worksheets/')) {
              if (/<[a-zA-Z0-9_:]*f\b[^>]*>/.test(content)) {
                hasFormulaCells = true;
              }
            }

            entries.set(entry.fileName, content);
            zipfile.readEntry();
          });

          readStream.on('error', (err) => {
            abort('STREAM_ERROR', `Stream error in entry ${entry.fileName}: ${err.message}`);
          });
        });
      });

      zipfile.on('end', () => {
        if (!aborted) {
          resolve({
            success: true,
            inputHash,
            entries,
            hasExternalLinks,
            hasFormulaCells,
          });
        }
      });

      zipfile.on('error', (err) => {
        abort('ZIP_ERROR', `ZIP archive reading error: ${err.message}`);
      });
    });
  });
}
