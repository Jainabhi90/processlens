/**
 * Pure TypeScript Zero-Dependency PDF-1.4 Document Generator.
 * Conforms to ISO 32000-1 / PDF-1.4 specification with vector graphics,
 * standard Type 1 fonts (Helvetica, Helvetica-Bold, Helvetica-Oblique, Courier),
 * table generation, vector charts, multi-page flows, and running headers/footers.
 */

export interface PageOptions {
  width?: number; // default 612 (US Letter width in points)
  height?: number; // default 792 (US Letter height in points)
  margins?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

export type StandardFont =
  | 'Helvetica'
  | 'Helvetica-Bold'
  | 'Helvetica-Oblique'
  | 'Helvetica-BoldOblique'
  | 'Courier'
  | 'Courier-Bold'
  | 'Times-Roman'
  | 'Times-Bold';

export interface TextOptions {
  font?: StandardFont;
  size?: number;
  color?: string; // Hex string e.g. '#0F172A'
  align?: 'left' | 'center' | 'right';
  maxWidth?: number;
  lineHeight?: number;
}

export interface RectOptions {
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  dash?: number[];
}

export interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  key?: string;
}

export interface TableOptions {
  x: number;
  y: number;
  columns: TableColumn[];
  rows: (string | number)[][];
  headerBackground?: string;
  headerTextColor?: string;
  alternateBackground?: string;
  borderColor?: string;
  rowHeight?: number;
  fontSize?: number;
}

export interface BarChartItem {
  label: string;
  value: number;
  formattedValue?: string;
  color?: string;
}

export interface BarChartOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  items: BarChartItem[];
  title?: string;
  unit?: string;
}

export interface GraphNode {
  id: string;
  label: string;
  sublabel?: string;
  highlight?: boolean;
}

export interface GraphEdge {
  from: string;
  to: string;
  label?: string;
}

/** Approximate Helvetica character widths per point size (scaled to 1000) */
const HELVETICA_CHAR_WIDTHS: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191,
  '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
  '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556,
  '8': 556, '9': 556, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556,
  '@': 1015, 'A': 667, 'B': 667, 'C': 722, 'D': 722, 'E': 667, 'F': 611, 'G': 778,
  'H': 722, 'I': 278, 'J': 500, 'K': 667, 'L': 556, 'M': 833, 'N': 722, 'O': 778,
  'P': 667, 'Q': 778, 'R': 722, 'S': 667, 'T': 611, 'U': 722, 'V': 667, 'W': 944,
  'X': 667, 'Y': 667, 'Z': 611, '[': 278, '\\': 278, ']': 278, '^': 469, '_': 556,
  '`': 333, 'a': 556, 'b': 556, 'c': 500, 'd': 556, 'e': 556, 'f': 278, 'g': 556,
  'h': 556, 'i': 222, 'j': 222, 'k': 500, 'l': 222, 'm': 833, 'n': 556, 'o': 556,
  'p': 556, 'q': 556, 'r': 333, 's': 500, 't': 278, 'u': 556, 'v': 500, 'w': 722,
  'x': 500, 'y': 500, 'z': 500, '{': 334, '|': 260, '}': 334, '~': 584,
};

function hexToRgb(hex: string): [number, number, number] {
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [
    Math.round(r * 1000) / 1000,
    Math.round(g * 1000) / 1000,
    Math.round(b * 1000) / 1000,
  ];
}

function escapePdfText(text: string): string {
  // Normalize characters to standard WinAnsi / ASCII
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/[\u2022\u25CF]/g, '*')
    .replace(/[^\x20-\x7E]/g, (char) => {
      const code = char.charCodeAt(0);
      if (code >= 160 && code <= 255) return `\\${code.toString(8).padStart(3, '0')}`;
      return '?';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export class PdfPage {
  public width: number;
  public height: number;
  public margins: { top: number; bottom: number; left: number; right: number };
  public content: string[] = [];
  public currentY: number;

  constructor(options?: PageOptions) {
    this.width = options?.width ?? 612; // 8.5" at 72dpi
    this.height = options?.height ?? 792; // 11" at 72dpi
    this.margins = options?.margins ?? { top: 40, bottom: 40, left: 40, right: 40 };
    this.currentY = this.margins.top;
  }

  // Convert top-down coordinate Y to bottom-up PDF coordinate Y
  private toPdfY(y: number): number {
    return Math.round((this.height - y) * 100) / 100;
  }

  public raw(op: string): void {
    this.content.push(op);
  }

  public setFillColor(hex: string): void {
    const [r, g, b] = hexToRgb(hex);
    this.content.push(`${r} ${g} ${b} rg`);
  }

  public setStrokeColor(hex: string): void {
    const [r, g, b] = hexToRgb(hex);
    this.content.push(`${r} ${g} ${b} RG`);
  }

  public setLineWidth(width: number): void {
    this.content.push(`${width} w`);
  }

  public drawRect(x: number, y: number, w: number, h: number, options?: RectOptions): void {
    this.content.push('q');
    if (options?.fill) {
      this.setFillColor(options.fill);
    }
    if (options?.stroke) {
      this.setStrokeColor(options.stroke);
    }
    if (options?.lineWidth !== undefined) {
      this.setLineWidth(options.lineWidth);
    }
    if (options?.dash) {
      this.content.push(`[${options.dash.join(' ')}] 0 d`);
    }

    const pdfY = this.toPdfY(y + h);
    this.content.push(`${x} ${pdfY} ${w} ${h} re`);

    if (options?.fill && options?.stroke) {
      this.content.push('B');
    } else if (options?.fill) {
      this.content.push('f');
    } else if (options?.stroke) {
      this.content.push('S');
    }
    this.content.push('Q');
  }

  public drawRoundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    options?: RectOptions
  ): void {
    r = Math.min(r, w / 2, h / 2);
    const k = 0.552284749831; // cubic bezier kappa for circle approximation
    const kr = r * k;

    this.content.push('q');
    if (options?.fill) this.setFillColor(options.fill);
    if (options?.stroke) this.setStrokeColor(options.stroke);
    if (options?.lineWidth !== undefined) this.setLineWidth(options.lineWidth);
    if (options?.dash) this.content.push(`[${options.dash.join(' ')}] 0 d`);

    // In PDF coordinates:
    const topY = this.toPdfY(y);
    const botY = this.toPdfY(y + h);
    const rightX = x + w;

    // Start at bottom-left corner arc
    this.content.push(`${x + r} ${botY} m`);
    // Bottom edge to bottom-right
    this.content.push(`${rightX - r} ${botY} l`);
    // Bottom-right corner
    this.content.push(`${rightX - r + kr} ${botY} ${rightX} ${botY + r - kr} ${rightX} ${botY + r} c`);
    // Right edge to top-right
    this.content.push(`${rightX} ${topY - r} l`);
    // Top-right corner
    this.content.push(`${rightX} ${topY - r + kr} ${rightX - r + kr} ${topY} ${rightX - r} ${topY} c`);
    // Top edge to top-left
    this.content.push(`${x + r} ${topY} l`);
    // Top-left corner
    this.content.push(`${x + r - kr} ${topY} ${x} ${topY - r + kr} ${x} ${topY - r} c`);
    // Left edge to bottom-left
    this.content.push(`${x} ${botY + r} l`);
    // Bottom-left corner
    this.content.push(`${x} ${botY + r - kr} ${x + r - kr} ${botY} ${x + r} ${botY} c`);

    if (options?.fill && options?.stroke) {
      this.content.push('B');
    } else if (options?.fill) {
      this.content.push('f');
    } else if (options?.stroke) {
      this.content.push('S');
    }
    this.content.push('Q');
  }

  public drawLine(x1: number, y1: number, x2: number, y2: number, options?: RectOptions): void {
    this.content.push('q');
    if (options?.stroke) this.setStrokeColor(options.stroke);
    if (options?.lineWidth !== undefined) this.setLineWidth(options.lineWidth);
    if (options?.dash) this.content.push(`[${options.dash.join(' ')}] 0 d`);

    this.content.push(`${x1} ${this.toPdfY(y1)} m`);
    this.content.push(`${x2} ${this.toPdfY(y2)} l`);
    this.content.push('S');
    this.content.push('Q');
  }

  public measureTextWidth(text: string, fontSize: number, font: StandardFont = 'Helvetica'): number {
    const isCourier = font.includes('Courier');
    if (isCourier) {
      return text.length * fontSize * 0.6;
    }
    const boldMultiplier = font.includes('Bold') ? 1.08 : 1.0;
    let width = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const charWidth = HELVETICA_CHAR_WIDTHS[char] ?? 556;
      width += (charWidth / 1000) * fontSize * boldMultiplier;
    }
    return Math.round(width * 100) / 100;
  }

  public drawText(text: string, x: number, y: number, options?: TextOptions): void {
    const font = options?.font ?? 'Helvetica';
    const size = options?.size ?? 10;
    const color = options?.color ?? '#0F172A';
    const align = options?.align ?? 'left';

    const textWidth = this.measureTextWidth(text, size, font);
    let targetX = x;

    if (align === 'center') {
      targetX = x - textWidth / 2;
    } else if (align === 'right') {
      targetX = x - textWidth;
    }

    const fontId = getFontId(font);
    const pdfY = this.toPdfY(y);

    this.content.push('q');
    this.setFillColor(color);
    this.content.push('BT');
    this.content.push(`/${fontId} ${size} Tf`);
    this.content.push(`${Math.round(targetX * 100) / 100} ${pdfY} Td`);
    this.content.push(`(${escapePdfText(text)}) Tj`);
    this.content.push('ET');
    this.content.push('Q');
  }

  public drawWrappedText(
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    options?: TextOptions
  ): number {
    const size = options?.size ?? 10;
    const lineHeight = options?.lineHeight ?? size * 1.35;
    const font = options?.font ?? 'Helvetica';

    const words = text.split(/\s+/);
    let currentLine = '';
    let curY = y;

    for (const word of words) {
      const testLine = currentLine.length > 0 ? `${currentLine} ${word}` : word;
      const testWidth = this.measureTextWidth(testLine, size, font);

      if (testWidth > maxWidth && currentLine.length > 0) {
        this.drawText(currentLine, x, curY, options);
        currentLine = word;
        curY += lineHeight;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine.length > 0) {
      this.drawText(currentLine, x, curY, options);
      curY += lineHeight;
    }

    return curY;
  }

  public splitTextIntoLines(
    text: string,
    maxWidth: number,
    fontSize: number = 10,
    font: StandardFont = 'Helvetica'
  ): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine.length > 0 ? `${currentLine} ${word}` : word;
      const testWidth = this.measureTextWidth(testLine, fontSize, font);

      if (testWidth > maxWidth && currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine);
    }

    return lines;
  }
}

function getFontId(font: StandardFont): string {
  switch (font) {
    case 'Helvetica-Bold':
      return 'F2';
    case 'Helvetica-Oblique':
      return 'F3';
    case 'Helvetica-BoldOblique':
      return 'F4';
    case 'Courier':
      return 'F5';
    case 'Courier-Bold':
      return 'F6';
    case 'Times-Roman':
      return 'F7';
    case 'Times-Bold':
      return 'F8';
    case 'Helvetica':
    default:
      return 'F1';
  }
}

export class PdfDocument {
  public pages: PdfPage[] = [];
  public currentPageIndex = 0;
  public defaultMargins = { top: 44, bottom: 44, left: 44, right: 44 };

  constructor() {
    this.addPage();
  }

  public addPage(options?: PageOptions): PdfPage {
    const page = new PdfPage({
      ...options,
      margins: options?.margins ?? this.defaultMargins,
    });
    this.pages.push(page);
    this.currentPageIndex = this.pages.length - 1;
    return page;
  }

  public get currentPage(): PdfPage {
    return this.pages[this.currentPageIndex];
  }

  public checkPageBreak(requiredHeight: number): PdfPage {
    const page = this.currentPage;
    const maxY = page.height - page.margins.bottom;
    if (page.currentY + requiredHeight > maxY) {
      return this.addPage();
    }
    return page;
  }

  /**
   * Builds and serializes the complete PDF-1.4 file buffer with correct xref and trailer.
   */
  public toBuffer(): Buffer {
    const objects: string[] = [];
    const offsets: number[] = [];

    // 1. Header
    let pdfString = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';

    // Object 1: Catalog placeholder
    offsets.push(0);
    objects.push('');

    // Object 2: Pages tree placeholder
    offsets.push(0);
    objects.push('');

    // Fonts: Define standard 14 fonts
    const fontDefs: Record<string, string> = {
      F1: 'Helvetica',
      F2: 'Helvetica-Bold',
      F3: 'Helvetica-Oblique',
      F4: 'Helvetica-BoldOblique',
      F5: 'Courier',
      F6: 'Courier-Bold',
      F7: 'Times-Roman',
      F8: 'Times-Bold',
    };

    const fontObjectIds: Record<string, number> = {};
    for (const [key, baseFont] of Object.entries(fontDefs)) {
      fontObjectIds[key] = objects.length + 1;
      offsets.push(0);
      objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${baseFont} /Encoding /WinAnsiEncoding >>`);
    }

    const pageObjectIds: number[] = [];

    // Replace total pages placeholder in all text before serializing
    const totalPagesCount = this.pages.length;
    for (const page of this.pages) {
      for (let i = 0; i < page.content.length; i++) {
        if (page.content[i].includes('__TOTAL_PAGES__')) {
          page.content[i] = page.content[i].replace(/__TOTAL_PAGES__/g, String(totalPagesCount));
        }
      }
    }

    // Now generate Page and Stream objects
    for (const page of this.pages) {
      const pageId = objects.length + 1;
      const streamId = pageId + 1;
      pageObjectIds.push(pageId);

      // Page object
      offsets.push(0);
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${page.width} ${page.height} ] /Contents ${streamId} 0 R /Resources << /Font << ` +
          Object.entries(fontObjectIds)
            .map(([k, id]) => `/${k} ${id} 0 R`)
            .join(' ') +
          ' >> >> >>'
      );

      // Stream object
      const streamContent = page.content.join('\n');
      const streamLength = Buffer.byteLength(streamContent, 'utf-8');
      offsets.push(0);
      objects.push(`<< /Length ${streamLength} >>\nstream\n${streamContent}\nendstream`);
    }

    // Now build Catalog and Pages tree definitions
    const catalogObj = '<< /Type /Catalog /Pages 2 0 R >>';
    const pagesTreeObj = `<< /Type /Pages /Kids [ ${pageObjectIds.map((id) => `${id} 0 R`).join(' ')} ] /Count ${pageObjectIds.length} >>`;

    // Reconstruct full PDF buffer with accurate byte offsets
    pdfString = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    offsets[0] = Buffer.byteLength(pdfString, 'utf-8');
    pdfString += `1 0 obj\n${catalogObj}\nendobj\n`;

    offsets[1] = Buffer.byteLength(pdfString, 'utf-8');
    pdfString += `2 0 obj\n${pagesTreeObj}\nendobj\n`;

    for (let i = 2; i < objects.length; i++) {
      offsets[i] = Buffer.byteLength(pdfString, 'utf-8');
      pdfString += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefOffset = Buffer.byteLength(pdfString, 'utf-8');
    pdfString += `xref\n0 ${objects.length + 1}\n`;
    pdfString += '0000000000 65535 f \n';
    for (let i = 0; i < objects.length; i++) {
      const off = offsets[i].toString().padStart(10, '0');
      pdfString += `${off} 00000 n \n`;
    }

    pdfString += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
    pdfString += `startxref\n${xrefOffset}\n%%EOF\n`;

    return Buffer.from(pdfString, 'utf-8');
  }
}
