/**
 * OpenXML / XLSX Worksheet and Workbook parser for ProcessLens.
 *
 * Requirements:
 * - Robust against XML namespace variants (e.g., standard <sheet> vs <x:sheet>).
 * - Parse sharedStrings.xml (handling both plain <t> and rich text <r><t>).
 * - Read rows by validated header names, not positional indexes.
 * - Detect duplicate headers (producing BAD_HEADER).
 * - Detect missing required headers (producing BAD_HEADER).
 * - Preserve original source sheet, row number, and raw field values for provenance.
 * - Zero external spreadsheet library execution; safe in-memory parsing.
 */

import type { Issue } from '../../contracts';

export interface ParsedRow {
  rowNum: number;
  rawValues: Record<string, string | number | boolean | null>;
}

export interface ParsedSheet {
  name: string;
  headerMap: Map<string, string>; // columnLetter -> normalizedHeader
  rawHeaders: string[];
  rows: ParsedRow[];
}

export interface WorkbookStructure {
  sheets: Map<string, ParsedSheet>;
  sheetOrder: string[];
  issues: Issue[];
}

export function unescapeXml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function parseSharedStrings(xml?: string): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siRegex = /<[a-zA-Z0-9_:]*si\b[^>]*>([\s\S]*?)<\/[a-zA-Z0-9_:]*si>/g;
  let match: RegExpExecArray | null;

  while ((match = siRegex.exec(xml)) !== null) {
    const siBody = match[1];
    const tMatches = [...siBody.matchAll(/<[a-zA-Z0-9_:]*t\b[^>]*>([^<]*)<\/[a-zA-Z0-9_:]*t>/g)];
    const text = tMatches.map((tm) => unescapeXml(tm[1])).join('');
    strings.push(text);
  }

  return strings;
}

export function normalizeHeaderName(name: string): string {
  return name.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function parseSheetXml(
  sheetName: string,
  xml: string,
  sharedStrings: string[]
): { sheet: ParsedSheet; sheetIssues: Issue[] } {
  const sheetIssues: Issue[] = [];
  const rowRegex = /<[a-zA-Z0-9_:]*row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/[a-zA-Z0-9_:]*row>/g;

  let headerRow: { rowNum: number; body: string } | null = null;
  const dataRows: { rowNum: number; body: string }[] = [];

  let rMatch: RegExpExecArray | null;
  while ((rMatch = rowRegex.exec(xml)) !== null) {
    const rowNum = parseInt(rMatch[1], 10);
    const body = rMatch[2];
    if (rowNum === 1) {
      headerRow = { rowNum, body };
    } else {
      dataRows.push({ rowNum, body });
    }
  }

  const headerMap = new Map<string, string>(); // colLetter -> normalized header
  const rawHeaders: string[] = [];
  const seenHeaders = new Set<string>();

  if (headerRow) {
    const cRegex = /<[a-zA-Z0-9_:]*c\b([^>]*)>([\s\S]*?)<\/[a-zA-Z0-9_:]*c>/g;
    let cMatch: RegExpExecArray | null;

    while ((cMatch = cRegex.exec(headerRow.body)) !== null) {
      const attrs = cMatch[1];
      const body = cMatch[2];
      const rAttr = attrs.match(/\br="([A-Z]+)(\d+)"/);
      if (!rAttr) continue;
      const colLetter = rAttr[1];

      const rawVal = extractCellValue(attrs, body, sharedStrings);
      if (rawVal !== null && rawVal !== undefined) {
        const strVal = String(rawVal).trim();
        if (strVal !== '') {
          rawHeaders.push(strVal);
          const normalized = normalizeHeaderName(strVal);
          if (seenHeaders.has(normalized)) {
            sheetIssues.push({
              code: 'BAD_HEADER',
              severity: 'fatal',
              sheet: sheetName,
              row: 1,
              caseId: null,
              eventIds: [],
              message: `Duplicate header found in sheet "${sheetName}": "${strVal}"`,
            });
          }
          seenHeaders.add(normalized);
          headerMap.set(colLetter, normalized);
        }
      }
    }
  } else {
    sheetIssues.push({
      code: 'BAD_HEADER',
      severity: 'fatal',
      sheet: sheetName,
      row: 1,
      caseId: null,
      eventIds: [],
      message: `Missing header row (row 1) in sheet "${sheetName}".`,
    });
  }

  // Parse data rows
  const parsedRows: ParsedRow[] = [];
  for (const { rowNum, body } of dataRows) {
    const rawValues: Record<string, string | number | boolean | null> = {};
    const cRegex = /<[a-zA-Z0-9_:]*c\b([^>]*)>([\s\S]*?)<\/[a-zA-Z0-9_:]*c>/g;
    let cMatch: RegExpExecArray | null;

    let rowHasData = false;
    while ((cMatch = cRegex.exec(body)) !== null) {
      const attrs = cMatch[1];
      const cellBody = cMatch[2];
      const rAttr = attrs.match(/\br="([A-Z]+)(\d+)"/);
      if (!rAttr) continue;
      const colLetter = rAttr[1];

      const header = headerMap.get(colLetter);
      if (!header) continue;

      const cellVal = extractCellValue(attrs, cellBody, sharedStrings);
      rawValues[header] = cellVal;
      if (cellVal !== null && cellVal !== undefined && cellVal !== '') {
        rowHasData = true;
      }
    }

    if (rowHasData) {
      parsedRows.push({ rowNum, rawValues });
    }
  }

  return {
    sheet: {
      name: sheetName,
      headerMap,
      rawHeaders,
      rows: parsedRows,
    },
    sheetIssues,
  };
}

function extractCellValue(
  attrs: string,
  body: string,
  sharedStrings: string[]
): string | number | boolean | null {
  const tAttr = attrs.match(/\bt="([^\"]+)"/)?.[1];

  if (tAttr === 's') {
    // Shared string index
    const vMatch = body.match(/<[a-zA-Z0-9_:]*v>([^<]*)<\/[a-zA-Z0-9_:]*v>/);
    if (!vMatch) return null;
    const idx = parseInt(vMatch[1], 10);
    return sharedStrings[idx] !== undefined ? sharedStrings[idx] : null;
  }

  if (tAttr === 'inlineStr') {
    // Inline string
    const tMatch = body.match(/<[a-zA-Z0-9_:]*t\b[^>]*>([^<]*)<\/[a-zA-Z0-9_:]*t>/);
    return tMatch ? unescapeXml(tMatch[1]) : null;
  }

  if (tAttr === 'b') {
    // Boolean
    const vMatch = body.match(/<[a-zA-Z0-9_:]*v>([^<]*)<\/[a-zA-Z0-9_:]*v>/);
    if (!vMatch) return null;
    return vMatch[1].trim() === '1';
  }

  if (tAttr === 'str') {
    // Direct formula result string or inline str
    const vMatch = body.match(/<[a-zA-Z0-9_:]*v>([^<]*)<\/[a-zA-Z0-9_:]*v>/);
    return vMatch ? unescapeXml(vMatch[1]) : null;
  }

  // Number or general value
  const vMatch = body.match(/<[a-zA-Z0-9_:]*v>([^<]*)<\/[a-zA-Z0-9_:]*v>/);
  if (!vMatch) return null;
  const text = unescapeXml(vMatch[1]).trim();
  if (text === '') return null;

  // If numeric
  const num = Number(text);
  if (!isNaN(num) && Number.isFinite(num)) {
    return num;
  }

  return text;
}

export function parseWorkbookStructure(
  entries: Map<string, string>
): WorkbookStructure {
  const issues: Issue[] = [];
  const sheets = new Map<string, ParsedSheet>();
  const sheetOrder: string[] = [];

  const wbXml = entries.get('xl/workbook.xml');
  const wbRelsXml = entries.get('xl/_rels/workbook.xml.rels');

  if (!wbXml) {
    issues.push({
      code: 'MISSING_SHEET',
      severity: 'fatal',
      sheet: 'Workbook',
      row: null,
      caseId: null,
      eventIds: [],
      message: 'Missing xl/workbook.xml in XLSX archive.',
    });
    return { sheets, sheetOrder, issues };
  }

  // Parse relationship mapping: Id -> Target
  const rels = new Map<string, string>();
  if (wbRelsXml) {
    const relRegex = /<Relationship\b([^>]+)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = relRegex.exec(wbRelsXml)) !== null) {
      const attrs = m[1];
      const idMatch = attrs.match(/\bId="([^"]+)"/);
      const targetMatch = attrs.match(/\bTarget="([^"]+)"/);
      if (idMatch && targetMatch) {
        let target = targetMatch[1].replace(/^\//, '');
        if (!target.startsWith('xl/')) {
          target = 'xl/' + target;
        }
        rels.set(idMatch[1], target);
      }
    }
  }

  // Parse shared strings
  const sharedStringsXml = entries.get('xl/sharedStrings.xml');
  const sharedStrings = parseSharedStrings(sharedStringsXml);

  // Parse sheet declarations in workbook.xml
  const sheetDeclRegex = /<[a-zA-Z0-9_:]*sheet\b([^>]+)\/?>/g;
  let sMatch: RegExpExecArray | null;

  while ((sMatch = sheetDeclRegex.exec(wbXml)) !== null) {
    const attrs = sMatch[1];
    const nameMatch = attrs.match(/\bname="([^"]+)"/);
    const rIdMatch = attrs.match(/\br:id="([^"]+)"/);

    if (nameMatch && rIdMatch) {
      const sheetName = unescapeXml(nameMatch[1]);
      const rId = rIdMatch[1];
      const targetPath = rels.get(rId);

      sheetOrder.push(sheetName);

      if (!targetPath || !entries.has(targetPath)) {
        issues.push({
          code: 'MISSING_SHEET',
          severity: 'fatal',
          sheet: sheetName,
          row: null,
          caseId: null,
          eventIds: [],
          message: `Worksheet entry not found in archive for sheet: ${sheetName}`,
        });
        continue;
      }

      const sheetXml = entries.get(targetPath)!;
      const { sheet, sheetIssues } = parseSheetXml(sheetName, sheetXml, sharedStrings);
      sheets.set(sheetName, sheet);
      issues.push(...sheetIssues);
    }
  }

  return { sheets, sheetOrder, issues };
}
