import { PdfPage } from './document';

export const COLORS = {
  primary: '#2563EB', // Blue-600
  primaryDark: '#1D4ED8', // Blue-700
  primaryLight: '#EFF6FF', // Blue-50
  slate900: '#0F172A',
  slate800: '#1E293B',
  slate700: '#334155',
  slate600: '#475569',
  slate500: '#64748B',
  slate400: '#94A3B8',
  slate200: '#E2E8F0',
  slate100: '#F1F5F9',
  slate50: '#F8FAFC',
  white: '#FFFFFF',
  emerald600: '#059669', // Conforming / Green
  emerald50: '#ECFDF5',
  rose600: '#E11D48', // Critical / Red
  rose50: '#FFF1F2',
  amber600: '#D97706', // Warning / Orange
  amber50: '#FFFBEB',
  purple600: '#7C3AED',
  purple50: '#FAF5FF',
};

export function drawPageHeader(page: PdfPage, datasetName: string, category: string = 'AUDIT REPORT'): void {
  const topY = 28;
  const leftX = page.margins.left;
  const rightX = page.width - page.margins.right;

  // ProcessLens Logo Pill
  page.drawRoundedRect(leftX, topY - 10, 80, 16, 3, { fill: COLORS.slate900 });
  page.drawText('PROCESSLENS', leftX + 40, topY + 1, {
    font: 'Helvetica-Bold',
    size: 7.5,
    color: COLORS.white,
    align: 'center',
  });

  // Category Badge
  page.drawText(`|  ${category.toUpperCase()}`, leftX + 88, topY + 1, {
    font: 'Helvetica-Bold',
    size: 8,
    color: COLORS.primary,
  });

  // Dataset Name right-aligned
  page.drawText(datasetName, rightX, topY + 1, {
    font: 'Helvetica',
    size: 8,
    color: COLORS.slate500,
    align: 'right',
  });

  // Divider line
  page.drawLine(leftX, topY + 10, rightX, topY + 10, {
    stroke: COLORS.slate200,
    lineWidth: 0.75,
  });
}

export function drawPageFooter(page: PdfPage, pageNumber: number, timestampText: string): void {
  const bottomY = page.height - 24;
  const leftX = page.margins.left;
  const rightX = page.width - page.margins.right;

  // Divider line
  page.drawLine(leftX, bottomY - 12, rightX, bottomY - 12, {
    stroke: COLORS.slate200,
    lineWidth: 0.75,
  });

  // Confidential notice
  page.drawText('CONFIDENTIAL & AUDIT GRADE  --  PROCESSLENS AUTOMATED CONFORMANCE ENGINE', leftX, bottomY, {
    font: 'Helvetica',
    size: 7,
    color: COLORS.slate400,
  });

  // Timestamp & Page number
  const pageStr = `Page ${pageNumber} of __TOTAL_PAGES__`;
  page.drawText(`${timestampText}  |  ${pageStr}`, rightX, bottomY, {
    font: 'Helvetica',
    size: 7.5,
    color: COLORS.slate500,
    align: 'right',
  });
}

export function drawSectionHeading(page: PdfPage, title: string, subtitle?: string): number {
  const leftX = page.margins.left;
  let curY = page.currentY;

  // Accent bar on the left
  page.drawRoundedRect(leftX, curY, 4, 18, 2, { fill: COLORS.primary });

  // Section title
  page.drawText(title, leftX + 12, curY + 14, {
    font: 'Helvetica-Bold',
    size: 14,
    color: COLORS.slate900,
  });
  curY += 22;

  if (subtitle) {
    page.drawText(subtitle, leftX + 12, curY + 2, {
      font: 'Helvetica',
      size: 8.5,
      color: COLORS.slate500,
    });
    curY += 16;
  }

  page.currentY = curY;
  return curY;
}

export interface MetricCard {
  label: string;
  value: string | number;
  unit?: string;
  badge?: string;
  badgeColor?: 'emerald' | 'rose' | 'amber' | 'primary';
  subtext?: string;
}

export function drawMetricGrid(page: PdfPage, cards: MetricCard[], columns: number = 3): number {
  const leftX = page.margins.left;
  const totalWidth = page.width - page.margins.left - page.margins.right;
  const gap = 10;
  const cardWidth = (totalWidth - gap * (columns - 1)) / columns;
  const cardHeight = 58;

  let curY = page.currentY;

  for (let i = 0; i < cards.length; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const cardX = leftX + col * (cardWidth + gap);
    const cardY = curY + row * (cardHeight + gap);

    const card = cards[i];

    // Card background
    page.drawRoundedRect(cardX, cardY, cardWidth, cardHeight, 4, {
      fill: COLORS.slate50,
      stroke: COLORS.slate200,
      lineWidth: 0.75,
    });

    // Label
    page.drawText(card.label.toUpperCase(), cardX + 10, cardY + 14, {
      font: 'Helvetica-Bold',
      size: 7,
      color: COLORS.slate500,
    });

    // Badge if any
    if (card.badge) {
      const badgeBg =
        card.badgeColor === 'emerald'
          ? COLORS.emerald50
          : card.badgeColor === 'rose'
            ? COLORS.rose50
            : card.badgeColor === 'amber'
              ? COLORS.amber50
              : COLORS.primaryLight;
      const badgeText =
        card.badgeColor === 'emerald'
          ? COLORS.emerald600
          : card.badgeColor === 'rose'
            ? COLORS.rose600
            : card.badgeColor === 'amber'
              ? COLORS.amber600
              : COLORS.primary;

      const badgeWidth = page.measureTextWidth(card.badge, 7, 'Helvetica-Bold') + 8;
      page.drawRoundedRect(cardX + cardWidth - badgeWidth - 8, cardY + 6, badgeWidth, 12, 3, {
        fill: badgeBg,
      });
      page.drawText(card.badge, cardX + cardWidth - badgeWidth / 2 - 8, cardY + 14.5, {
        font: 'Helvetica-Bold',
        size: 6.5,
        color: badgeText,
        align: 'center',
      });
    }

    // Value
    const valStr = String(card.value);
    page.drawText(valStr, cardX + 10, cardY + 36, {
      font: 'Helvetica-Bold',
      size: 16,
      color: COLORS.slate900,
    });

    // Unit
    if (card.unit) {
      const valWidth = page.measureTextWidth(valStr, 16, 'Helvetica-Bold');
      page.drawText(card.unit, cardX + 10 + valWidth + 4, cardY + 36, {
        font: 'Helvetica',
        size: 9,
        color: COLORS.slate500,
      });
    }

    // Subtext
    if (card.subtext) {
      page.drawText(card.subtext, cardX + 10, cardY + 49, {
        font: 'Helvetica',
        size: 7.5,
        color: COLORS.slate500,
      });
    }
  }

  const rowsCount = Math.ceil(cards.length / columns);
  curY += rowsCount * (cardHeight + gap) + 4;
  page.currentY = curY;
  return curY;
}

export function drawTable(
  page: PdfPage,
  columns: { header: string; width: number; align?: 'left' | 'center' | 'right' }[],
  rows: (string | number)[][],
  options?: {
    startY?: number;
    fontSize?: number;
    rowHeight?: number;
    headerBg?: string;
  }
): number {
  const leftX = page.margins.left;
  let curY = options?.startY ?? page.currentY;
  const rowHeight = options?.rowHeight ?? 18;
  const fontSize = options?.fontSize ?? 7.5;
  const headerBg = options?.headerBg ?? COLORS.slate800;

  const totalWidth = columns.reduce((sum, c) => sum + c.width, 0);

  // Header background
  page.drawRoundedRect(leftX, curY, totalWidth, rowHeight + 2, 3, { fill: headerBg });

  // Header text
  let colX = leftX;
  for (const col of columns) {
    const textX =
      col.align === 'right'
        ? colX + col.width - 6
        : col.align === 'center'
          ? colX + col.width / 2
          : colX + 6;

    page.drawText(col.header.toUpperCase(), textX, curY + 13, {
      font: 'Helvetica-Bold',
      size: fontSize,
      color: COLORS.white,
      align: col.align ?? 'left',
    });
    colX += col.width;
  }
  curY += rowHeight + 4;

  // Data rows
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const isAlt = r % 2 === 1;

    // Alternating background
    if (isAlt) {
      page.drawRect(leftX, curY, totalWidth, rowHeight, { fill: COLORS.slate50 });
    }

    // Border line bottom
    page.drawLine(leftX, curY + rowHeight, leftX + totalWidth, curY + rowHeight, {
      stroke: COLORS.slate200,
      lineWidth: 0.5,
    });

    colX = leftX;
    for (let c = 0; c < columns.length; c++) {
      const col = columns[c];
      const val = row[c] !== undefined && row[c] !== null ? String(row[c]) : '-';

      // Truncate text cleanly with ellipsis if wider than column width
      const maxTextWidth = Math.max(10, col.width - 12);
      let displayVal = val;
      if (page.measureTextWidth(displayVal, fontSize, 'Helvetica') > maxTextWidth) {
        while (displayVal.length > 3 && page.measureTextWidth(displayVal + '...', fontSize, 'Helvetica') > maxTextWidth) {
          displayVal = displayVal.slice(0, -1);
        }
        displayVal = displayVal.trim() + '...';
      }

      const textX =
        col.align === 'right'
          ? colX + col.width - 6
          : col.align === 'center'
            ? colX + col.width / 2
            : colX + 6;

      page.drawText(displayVal, textX, curY + 12, {
        font: 'Helvetica',
        size: fontSize,
        color: COLORS.slate800,
        align: col.align ?? 'left',
      });
      colX += col.width;
    }

    curY += rowHeight;
  }

  page.currentY = curY + 6;
  return curY + 6;
}

export function drawHorizontalBarChart(
  page: PdfPage,
  items: { label: string; value: number; unit?: string; color?: string }[],
  options?: {
    width?: number;
    title?: string;
    labelWidth?: number;
  }
): number {
  const leftX = page.margins.left;
  let curY = page.currentY;
  const totalWidth = options?.width ?? (page.width - page.margins.left - page.margins.right);
  const labelWidth = options?.labelWidth ?? 140;
  const barAreaWidth = totalWidth - labelWidth - 70;
  const rowHeight = 20;

  if (options?.title) {
    page.drawText(options.title, leftX, curY + 10, {
      font: 'Helvetica-Bold',
      size: 9,
      color: COLORS.slate700,
    });
    curY += 16;
  }

  const maxValue = Math.max(...items.map((i) => i.value), 1);

  for (const item of items) {
    // Label
    page.drawText(item.label, leftX, curY + 12, {
      font: 'Helvetica',
      size: 7.5,
      color: COLORS.slate700,
    });

    // Bar background track
    const barX = leftX + labelWidth;
    page.drawRoundedRect(barX, curY + 3, barAreaWidth, 11, 2, {
      fill: COLORS.slate100,
    });

    // Filled bar
    const barW = Math.max(3, (item.value / maxValue) * barAreaWidth);
    page.drawRoundedRect(barX, curY + 3, barW, 11, 2, {
      fill: item.color ?? COLORS.primary,
    });

    // Value text
    const unitStr = item.unit ? ` ${item.unit}` : '';
    page.drawText(`${item.value}${unitStr}`, barX + barAreaWidth + 8, curY + 12, {
      font: 'Helvetica-Bold',
      size: 7.5,
      color: COLORS.slate800,
    });

    curY += rowHeight;
  }

  page.currentY = curY + 6;
  return curY + 6;
}

export function drawProcessFlowchart(
  page: PdfPage,
  nodes: { label: string; sub?: string; tag?: string; tagColor?: string }[]
): number {
  const leftX = page.margins.left;
  const totalWidth = page.width - page.margins.left - page.margins.right;
  let curY = page.currentY;

  // Horizontal layout if <= 5 nodes, otherwise wrapped rows
  const maxPerRow = 4;
  const nodeWidth = (totalWidth - (maxPerRow - 1) * 24) / maxPerRow;
  const nodeHeight = 44;

  for (let i = 0; i < nodes.length; i++) {
    const col = i % maxPerRow;
    const row = Math.floor(i / maxPerRow);

    const x = leftX + col * (nodeWidth + 24);
    const y = curY + row * (nodeHeight + 20);

    const node = nodes[i];

    // Node Box
    page.drawRoundedRect(x, y, nodeWidth, nodeHeight, 4, {
      fill: COLORS.white,
      stroke: COLORS.primary,
      lineWidth: 1,
    });

    // Node number badge
    page.drawRoundedRect(x + 6, y + 6, 14, 12, 2, { fill: COLORS.primaryLight });
    page.drawText(String(i + 1), x + 13, y + 14.5, {
      font: 'Helvetica-Bold',
      size: 6.5,
      color: COLORS.primary,
      align: 'center',
    });

    // Step Name with width protection
    const maxLabelWidth = nodeWidth - 28;
    let displayLabel = node.label;
    if (page.measureTextWidth(displayLabel, 7.5, 'Helvetica-Bold') > maxLabelWidth) {
      while (displayLabel.length > 3 && page.measureTextWidth(displayLabel + '...', 7.5, 'Helvetica-Bold') > maxLabelWidth) {
        displayLabel = displayLabel.slice(0, -1);
      }
      displayLabel = displayLabel.trim() + '...';
    }

    page.drawText(displayLabel, x + 24, y + 15, {
      font: 'Helvetica-Bold',
      size: 7.5,
      color: COLORS.slate900,
    });

    // Subtitle / Duration
    if (node.sub) {
      page.drawText(node.sub, x + 8, y + 33, {
        font: 'Helvetica',
        size: 7,
        color: COLORS.slate500,
      });
    }

    // Connector arrow to next node in same row
    if (col < maxPerRow - 1 && i < nodes.length - 1) {
      const arrowX = x + nodeWidth + 4;
      const arrowY = y + nodeHeight / 2;
      page.drawLine(arrowX, arrowY, arrowX + 14, arrowY, {
        stroke: COLORS.slate400,
        lineWidth: 1,
      });
      // Arrowhead
      page.drawLine(arrowX + 11, arrowY - 3, arrowX + 15, arrowY, {
        stroke: COLORS.slate400,
        lineWidth: 1,
      });
      page.drawLine(arrowX + 11, arrowY + 3, arrowX + 15, arrowY, {
        stroke: COLORS.slate400,
        lineWidth: 1,
      });
    } else if (col === maxPerRow - 1 && i < nodes.length - 1) {
      // Transition indicator to next row
      const downX = x + nodeWidth / 2;
      const downY = y + nodeHeight + 2;
      page.drawLine(downX, downY, downX, downY + 14, {
        stroke: COLORS.slate400,
        lineWidth: 1,
      });
      page.drawLine(downX - 3, downY + 11, downX, downY + 15, {
        stroke: COLORS.slate400,
        lineWidth: 1,
      });
      page.drawLine(downX + 3, downY + 11, downX, downY + 15, {
        stroke: COLORS.slate400,
        lineWidth: 1,
      });
    }
  }

  const totalRows = Math.ceil(nodes.length / maxPerRow);
  curY += totalRows * (nodeHeight + 20) + 4;
  page.currentY = curY;
  return curY;
}
