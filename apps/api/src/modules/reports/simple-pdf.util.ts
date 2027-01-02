/**
 * Zero-dependency vector PDF 1.4 report engine for FitMind AI.
 * Produces multi-page, styled executive health reports with brand banners,
 * KPI cards, vector bar charts, structured zebra-striped tables, and page footers
 * without requiring headless Chromium or Puppeteer on memory-constrained hosts.
 */

export type RgbColor = [number, number, number];

export const PDF_COLORS = {
  emerald: [5 / 255, 150 / 255, 105 / 255] as RgbColor,
  emeraldDark: [4 / 255, 120 / 255, 87 / 255] as RgbColor,
  emeraldSoft: [236 / 255, 253 / 255, 245 / 255] as RgbColor,
  emeraldBorder: [167 / 255, 243 / 255, 208 / 255] as RgbColor,
  teal: [13 / 255, 148 / 255, 136 / 255] as RgbColor,
  tealSoft: [240 / 255, 253 / 255, 250 / 255] as RgbColor,
  slate900: [15 / 255, 23 / 255, 42 / 255] as RgbColor,
  slate700: [51 / 255, 65 / 255, 85 / 255] as RgbColor,
  slate500: [100 / 255, 116 / 255, 139 / 255] as RgbColor,
  slate300: [203 / 255, 213 / 255, 225 / 255] as RgbColor,
  slate200: [226 / 255, 232 / 255, 240 / 255] as RgbColor,
  slate100: [241 / 255, 245 / 255, 249 / 255] as RgbColor,
  slate50: [248 / 255, 250 / 255, 252 / 255] as RgbColor,
  white: [1, 1, 1] as RgbColor,
  amberBg: [255 / 255, 251 / 255, 235 / 255] as RgbColor,
  amberBorder: [253 / 255, 230 / 255, 138 / 255] as RgbColor,
  amberText: [146 / 255, 64 / 255, 14 / 255] as RgbColor,
};

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function colorCmd(c: RgbColor, mode: 'rg' | 'RG'): string {
  return `${fmt(c[0])} ${fmt(c[1])} ${fmt(c[2])} ${mode}`;
}

export function escapePdfText(text: string): string {
  return String(text ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  const avg = bold ? 0.54 : 0.49;
  return text.length * fontSize * avg;
}

function wrapText(text: string, maxWidth: number, fontSize: number, bold = false): string[] {
  const cleaned = String(text ?? '').trim();
  if (!cleaned) return [''];
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (estimateTextWidth(candidate, fontSize, bold) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function truncateText(text: string, maxWidth: number, fontSize: number, bold = false): string {
  const s = String(text ?? '');
  if (estimateTextWidth(s, fontSize, bold) <= maxWidth) return s;
  let cut = s;
  while (cut.length > 3 && estimateTextWidth(`${cut}...`, fontSize, bold) > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

export interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

export class FitMindPdfBuilder {
  readonly pageWidth = 612;
  readonly pageHeight = 792;
  readonly margin = 38;
  readonly contentWidth = 612 - 38 * 2; // 536 pt
  readonly bottomMargin = 46;

  private pages: string[][] = [];
  private current: string[] = [];
  /** Current Y measured from BOTTOM of page (PDF coordinates). */
  public cursorY = 792 - 38;

  constructor(
    private readonly runningTitle: string,
    private readonly footerRight: string,
  ) {
    this.startPage(false);
  }

  private startPage(withRunningHeader: boolean) {
    if (this.current.length > 0) {
      this.pages.push(this.current);
    }
    this.current = [];
    this.cursorY = this.pageHeight - this.margin;

    if (withRunningHeader) {
      this.drawRect(0, this.pageHeight - 30, this.pageWidth, 30, PDF_COLORS.slate900);
      this.drawRect(0, this.pageHeight - 32, this.pageWidth, 2, PDF_COLORS.emerald);
      this.drawText(this.runningTitle, this.margin, this.pageHeight - 19, 8.5, PDF_COLORS.white, true);
      this.drawText(
        'Personal Wellness Summary',
        this.pageWidth - this.margin,
        this.pageHeight - 19,
        8,
        PDF_COLORS.slate300,
        false,
        'right',
      );
      this.cursorY = this.pageHeight - 52;
    }
  }

  ensureSpace(neededHeight: number) {
    if (this.cursorY - neededHeight < this.bottomMargin) {
      this.startPage(true);
    }
  }

  newPage() {
    this.startPage(true);
  }

  drawRect(x: number, y: number, w: number, h: number, fill?: RgbColor, stroke?: RgbColor, lineWidth = 0.6) {
    this.current.push('q');
    this.current.push(`${fmt(lineWidth)} w`);
    if (fill) this.current.push(colorCmd(fill, 'rg'));
    if (stroke) this.current.push(colorCmd(stroke, 'RG'));
    this.current.push(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re`);
    if (fill && stroke) this.current.push('B');
    else if (fill) this.current.push('f');
    else if (stroke) this.current.push('S');
    this.current.push('Q');
  }

  drawRoundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill?: RgbColor,
    stroke?: RgbColor,
    lineWidth = 0.7,
  ) {
    const rr = Math.min(r, w / 2, h / 2);
    const k = 0.55228475 * rr;
    this.current.push('q');
    this.current.push(`${fmt(lineWidth)} w`);
    if (fill) this.current.push(colorCmd(fill, 'rg'));
    if (stroke) this.current.push(colorCmd(stroke, 'RG'));
    this.current.push(`${fmt(x + rr)} ${fmt(y)} m`);
    this.current.push(`${fmt(x + w - rr)} ${fmt(y)} l`);
    this.current.push(`${fmt(x + w - rr + k)} ${fmt(y)} ${fmt(x + w)} ${fmt(y + rr - k)} ${fmt(x + w)} ${fmt(y + rr)} c`);
    this.current.push(`${fmt(x + w)} ${fmt(y + h - rr)} l`);
    this.current.push(`${fmt(x + w)} ${fmt(y + h - rr + k)} ${fmt(x + w - rr + k)} ${fmt(y + h)} ${fmt(x + w - rr)} ${fmt(y + h)} c`);
    this.current.push(`${fmt(x + rr)} ${fmt(y + h)} l`);
    this.current.push(`${fmt(x + rr - k)} ${fmt(y + h)} ${fmt(x)} ${fmt(y + h - rr + k)} ${fmt(x)} ${fmt(y + h - rr)} c`);
    this.current.push(`${fmt(x)} ${fmt(y + rr)} l`);
    this.current.push(`${fmt(x)} ${fmt(y + rr - k)} ${fmt(x + rr - k)} ${fmt(y)} ${fmt(x + rr)} ${fmt(y)} c`);
    this.current.push('h');
    if (fill && stroke) this.current.push('B');
    else if (fill) this.current.push('f');
    else if (stroke) this.current.push('S');
    this.current.push('Q');
  }

  drawLine(x1: number, y1: number, x2: number, y2: number, stroke: RgbColor, width = 0.6, dashed = false) {
    this.current.push('q');
    this.current.push(`${fmt(width)} w`);
    this.current.push(colorCmd(stroke, 'RG'));
    if (dashed) this.current.push('[3 2] 0 d');
    this.current.push(`${fmt(x1)} ${fmt(y1)} m ${fmt(x2)} ${fmt(y2)} l S`);
    this.current.push('Q');
  }

  drawText(
    text: string,
    x: number,
    y: number,
    size: number,
    color: RgbColor,
    bold = false,
    align: 'left' | 'center' | 'right' = 'left',
  ) {
    const safe = escapePdfText(text);
    let drawX = x;
    const estW = estimateTextWidth(safe, size, bold);
    if (align === 'right') drawX = x - estW;
    else if (align === 'center') drawX = x - estW / 2;

    this.current.push('BT');
    this.current.push(colorCmd(color, 'rg'));
    this.current.push(`/${bold ? 'F2' : 'F1'} ${fmt(size)} Tf`);
    this.current.push(`1 0 0 1 ${fmt(drawX)} ${fmt(y)} Tm`);
    this.current.push(`(${safe}) Tj`);
    this.current.push('ET');
  }

  /** Branded full-width Page 1 Hero Header */
  drawHeroBanner(title: string, subtitle: string, metaRightTop: string, metaRightBottom: string) {
    const bannerH = 88;
    const topY = this.pageHeight;
    this.drawRect(0, topY - bannerH, this.pageWidth, bannerH, PDF_COLORS.slate900);
    // Decorative Emerald & Teal accent strip
    this.drawRect(0, topY - bannerH - 4, this.pageWidth * 0.62, 4, PDF_COLORS.emerald);
    this.drawRect(this.pageWidth * 0.62, topY - bannerH - 4, this.pageWidth * 0.38, 4, PDF_COLORS.teal);

    // Vector FitMind Logo Pulse Mark
    const lx = this.margin;
    const ly = topY - 58;
    this.drawRoundedRect(lx, ly, 34, 34, 8, PDF_COLORS.emerald);
    this.current.push('q');
    this.current.push('2.2 w');
    this.current.push('1 J 1 j');
    this.current.push(colorCmd(PDF_COLORS.white, 'RG'));
    this.current.push(
      `${fmt(lx + 6)} ${fmt(ly + 16)} m ${fmt(lx + 11)} ${fmt(ly + 16)} l ${fmt(lx + 14.5)} ${fmt(ly + 25)} l ${fmt(lx + 19.5)} ${fmt(ly + 8)} l ${fmt(lx + 23)} ${fmt(ly + 16)} l ${fmt(lx + 28)} ${fmt(ly + 16)} l S`,
    );
    this.current.push('Q');

    this.drawText('FitMind AI', lx + 44, topY - 36, 17, PDF_COLORS.white, true);
    this.drawText(title, lx + 44, topY - 54, 11.5, PDF_COLORS.emeraldBorder, true);
    this.drawText(subtitle, lx + 44, topY - 68, 8.2, PDF_COLORS.slate300, false);

    this.drawText(metaRightTop, this.pageWidth - this.margin, topY - 40, 8.5, PDF_COLORS.white, true, 'right');
    this.drawText(metaRightBottom, this.pageWidth - this.margin, topY - 54, 7.8, PDF_COLORS.slate300, false, 'right');
    this.drawText('CONFIDENTIAL PERSONAL RECORD', this.pageWidth - this.margin, topY - 69, 6.8, PDF_COLORS.emeraldBorder, true, 'right');

    this.cursorY = topY - bannerH - 22;
  }

  drawSectionTitle(title: string, subtitle?: string) {
    this.ensureSpace(subtitle ? 38 : 26);
    this.drawRect(this.margin, this.cursorY - 12, 3.5, 13, PDF_COLORS.emerald);
    this.drawText(title.toUpperCase(), this.margin + 10, this.cursorY - 9.5, 9.5, PDF_COLORS.slate900, true);
    if (subtitle) {
      this.drawText(subtitle, this.pageWidth - this.margin, this.cursorY - 9.5, 7.5, PDF_COLORS.slate500, false, 'right');
    }
    this.drawLine(this.margin, this.cursorY - 16, this.pageWidth - this.margin, this.cursorY - 16, PDF_COLORS.slate200, 0.7);
    this.cursorY -= 25;
  }

  /** Key-Value Grid Box (e.g., Member Profile & Health Baseline) */
  drawInfoCard(pairs: Array<{ label: string; value: string }>, columns = 3) {
    const gap = 10;
    const rows = Math.ceil(pairs.length / columns);
    const rowH = 26;
    const padY = 10;
    const cardH = rows * rowH + padY * 2;
    this.ensureSpace(cardH + 10);

    const cardBottom = this.cursorY - cardH;
    this.drawRoundedRect(this.margin, cardBottom, this.contentWidth, cardH, 6, PDF_COLORS.slate50, PDF_COLORS.slate200, 0.7);

    const colW = (this.contentWidth - 24 - gap * (columns - 1)) / columns;
    pairs.forEach((p, idx) => {
      const r = Math.floor(idx / columns);
      const c = idx % columns;
      const x = this.margin + 12 + c * (colW + gap);
      const yTop = this.cursorY - padY - r * rowH;
      this.drawText(p.label.toUpperCase(), x, yTop - 8, 6.4, PDF_COLORS.slate500, true);
      this.drawText(truncateText(p.value, colW, 8.8, true), x, yTop - 19, 8.8, PDF_COLORS.slate900, true);
    });

    this.cursorY = cardBottom - 14;
  }

  /** Row of visual KPI summary cards */
  drawKpiGrid(cards: Array<{ label: string; value: string; hint?: string; accent?: 'emerald' | 'teal' | 'slate' }>, perRow = 4) {
    const gap = 9;
    const cardH = 52;
    const cardW = (this.contentWidth - gap * (perRow - 1)) / perRow;
    const totalRows = Math.ceil(cards.length / perRow);

    for (let r = 0; r < totalRows; r += 1) {
      this.ensureSpace(cardH + 10);
      const rowBottom = this.cursorY - cardH;
      const slice = cards.slice(r * perRow, r * perRow + perRow);

      slice.forEach((card, c) => {
        const x = this.margin + c * (cardW + gap);
        const bg =
          card.accent === 'emerald'
            ? PDF_COLORS.emeraldSoft
            : card.accent === 'teal'
              ? PDF_COLORS.tealSoft
              : PDF_COLORS.white;
        const border =
          card.accent === 'emerald'
            ? PDF_COLORS.emeraldBorder
            : card.accent === 'teal'
              ? PDF_COLORS.emeraldBorder
              : PDF_COLORS.slate200;
        const barColor =
          card.accent === 'teal'
            ? PDF_COLORS.teal
            : card.accent === 'slate'
              ? PDF_COLORS.slate500
              : PDF_COLORS.emerald;

        this.drawRoundedRect(x, rowBottom, cardW, cardH, 6, bg, border, 0.7);
        this.drawRect(x, rowBottom + cardH - 3, cardW, 3, barColor);
        this.drawText(truncateText(card.label.toUpperCase(), cardW - 16, 6.4, true), x + 9, rowBottom + cardH - 15, 6.4, PDF_COLORS.slate500, true);
        this.drawText(truncateText(card.value, cardW - 16, 13, true), x + 9, rowBottom + 18, 13, PDF_COLORS.slate900, true);
        if (card.hint) {
          this.drawText(truncateText(card.hint, cardW - 16, 6.8, false), x + 9, rowBottom + 7, 6.8, PDF_COLORS.slate500, false);
        }
      });

      this.cursorY = rowBottom - (r < totalRows - 1 ? 8 : 14);
    }
  }

  /** Vector Bar Chart with optional horizontal target line */
  drawBarChart(
    title: string,
    bars: Array<{ label: string; value: number }>,
    targetValue?: number | null,
    unitLabel = 'kcal',
  ) {
    const chartH = 128;
    this.ensureSpace(chartH + 14);
    const boxBottom = this.cursorY - chartH;
    this.drawRoundedRect(this.margin, boxBottom, this.contentWidth, chartH, 6, PDF_COLORS.white, PDF_COLORS.slate200, 0.7);
    this.drawText(title, this.margin + 12, boxBottom + chartH - 16, 8.8, PDF_COLORS.slate900, true);
    if (targetValue && targetValue > 0) {
      this.drawText(
        `Target: ${targetValue.toLocaleString()} ${unitLabel}`,
        this.pageWidth - this.margin - 12,
        boxBottom + chartH - 16,
        7.3,
        PDF_COLORS.emeraldDark,
        true,
        'right',
      );
    }

    const plotLeft = this.margin + 42;
    const plotRight = this.pageWidth - this.margin - 14;
    const plotBottom = boxBottom + 24;
    const plotTop = boxBottom + chartH - 28;
    const plotW = plotRight - plotLeft;
    const plotH = plotTop - plotBottom;

    const maxData = Math.max(...bars.map((b) => b.value), targetValue ?? 0, 100);
    const niceMax = Math.ceil((maxData * 1.15) / 100) * 100;

    // Gridlines
    [0, 0.5, 1].forEach((pct) => {
      const y = plotBottom + plotH * pct;
      this.drawLine(plotLeft, y, plotRight, y, PDF_COLORS.slate200, 0.5, pct > 0);
      this.drawText(String(Math.round(niceMax * pct)), plotLeft - 5, y - 2.5, 6.5, PDF_COLORS.slate500, false, 'right');
    });

    const n = bars.length;
    if (n > 0) {
      const step = plotW / n;
      const barW = Math.min(24, Math.max(4, step * 0.62));
      const labelEvery = n <= 10 ? 1 : n <= 20 ? 2 : 4;

      bars.forEach((b, i) => {
        const cx = plotLeft + i * step + step / 2;
        const bh = Math.max(b.value > 0 ? 2 : 0, (b.value / niceMax) * plotH);
        const fill = b.value > 0 ? (targetValue && b.value > targetValue * 1.1 ? PDF_COLORS.teal : PDF_COLORS.emerald) : PDF_COLORS.slate200;
        this.drawRect(cx - barW / 2, plotBottom, barW, bh, fill);

        if (i % labelEvery === 0 || i === n - 1) {
          this.drawText(b.label, cx, plotBottom - 10, 6.2, PDF_COLORS.slate500, false, 'center');
        }
      });
    }

    if (targetValue && targetValue > 0 && targetValue <= niceMax) {
      const ty = plotBottom + (targetValue / niceMax) * plotH;
      this.drawLine(plotLeft, ty, plotRight, ty, PDF_COLORS.emeraldDark, 0.9, true);
    }

    this.cursorY = boxBottom - 14;
  }

  /** Multi-page styled data table with zebra rows & repeating header */
  drawTable(columns: TableColumn[], rows: string[][], emptyMessage = 'No records logged in this period.') {
    const headerH = 20;
    const rowH = 16.5;

    const renderHeader = () => {
      const bottom = this.cursorY - headerH;
      this.drawRect(this.margin, bottom, this.contentWidth, headerH, PDF_COLORS.slate900);
      let x = this.margin;
      for (const col of columns) {
        const align = col.align ?? 'left';
        const tx =
          align === 'right' ? x + col.width - 5 : align === 'center' ? x + col.width / 2 : x + 5;
        this.drawText(truncateText(col.header, col.width - 8, 7, true), tx, bottom + 7, 7, PDF_COLORS.white, true, align);
        x += col.width;
      }
      this.cursorY = bottom;
    };

    this.ensureSpace(headerH + rowH * 2);
    renderHeader();

    if (rows.length === 0) {
      const bottom = this.cursorY - 22;
      this.drawRect(this.margin, bottom, this.contentWidth, 22, PDF_COLORS.slate50, PDF_COLORS.slate200, 0.5);
      this.drawText(emptyMessage, this.margin + 8, bottom + 8, 7.8, PDF_COLORS.slate500, false);
      this.cursorY = bottom - 12;
      return;
    }

    rows.forEach((row, idx) => {
      if (this.cursorY - rowH < this.bottomMargin) {
        this.startPage(true);
        renderHeader();
      }
      const bottom = this.cursorY - rowH;
      this.drawRect(
        this.margin,
        bottom,
        this.contentWidth,
        rowH,
        idx % 2 === 1 ? PDF_COLORS.slate50 : PDF_COLORS.white,
        PDF_COLORS.slate200,
        0.35,
      );

      let x = this.margin;
      columns.forEach((col, cIdx) => {
        const align = col.align ?? 'left';
        const val = row[cIdx] ?? '-';
        const tx =
          align === 'right' ? x + col.width - 5 : align === 'center' ? x + col.width / 2 : x + 5;
        this.drawText(
          truncateText(val, col.width - 8, 7.2, cIdx === 0),
          tx,
          bottom + 5.5,
          7.2,
          cIdx === 0 ? PDF_COLORS.slate900 : PDF_COLORS.slate700,
          cIdx === 0,
          align,
        );
        x += col.width;
      });
      this.cursorY = bottom;
    });

    this.cursorY -= 14;
  }

  /** Styled callout box (insights / disclaimer) */
  drawCallout(title: string, bullets: string[], tone: 'emerald' | 'amber' = 'emerald') {
    const lineH = 11;
    const innerW = this.contentWidth - 26;
    const wrapped: string[] = [];
    for (const b of bullets) {
      const parts = wrapText(b, innerW, 7.8, false);
      parts.forEach((p, idx) => wrapped.push(idx === 0 ? `- ${p}` : `  ${p}`));
    }
    const boxH = 22 + wrapped.length * lineH + 8;
    this.ensureSpace(boxH + 10);

    const bottom = this.cursorY - boxH;
    const bg = tone === 'amber' ? PDF_COLORS.amberBg : PDF_COLORS.emeraldSoft;
    const border = tone === 'amber' ? PDF_COLORS.amberBorder : PDF_COLORS.emeraldBorder;
    const accent = tone === 'amber' ? PDF_COLORS.amberText : PDF_COLORS.emeraldDark;

    this.drawRoundedRect(this.margin, bottom, this.contentWidth, boxH, 6, bg, border, 0.7);
    this.drawRect(this.margin, bottom, 3.5, boxH, accent);
    this.drawText(title.toUpperCase(), this.margin + 12, bottom + boxH - 14, 7.5, accent, true);
    wrapped.forEach((line, idx) => {
      this.drawText(line, this.margin + 12, bottom + boxH - 26 - idx * lineH, 7.8, PDF_COLORS.slate700, false);
    });

    this.cursorY = bottom - 12;
  }

  finalize(): Buffer {
    if (this.current.length > 0) {
      this.pages.push(this.current);
      this.current = [];
    }

    const totalPages = this.pages.length;
    // Stamp footers on every page
    this.pages.forEach((pageCmds, i) => {
      const footerLineY = 30;
      pageCmds.push('q');
      pageCmds.push(`0.6 w ${colorCmd(PDF_COLORS.slate200, 'RG')}`);
      pageCmds.push(`${fmt(this.margin)} ${fmt(footerLineY)} m ${fmt(this.pageWidth - this.margin)} ${fmt(footerLineY)} l S`);
      pageCmds.push('Q');

      pageCmds.push('BT');
      pageCmds.push(colorCmd(PDF_COLORS.slate500, 'rg'));
      pageCmds.push('/F1 7.2 Tf');
      pageCmds.push(`1 0 0 1 ${fmt(this.margin)} 18 Tm`);
      pageCmds.push(`(${escapePdfText(`FitMind AI  |  ${this.footerRight}`)}) Tj`);
      pageCmds.push('ET');

      const pageLabel = `Page ${i + 1} of ${totalPages}`;
      const lw = estimateTextWidth(pageLabel, 7.2, true);
      pageCmds.push('BT');
      pageCmds.push(colorCmd(PDF_COLORS.slate700, 'rg'));
      pageCmds.push('/F2 7.2 Tf');
      pageCmds.push(`1 0 0 1 ${fmt(this.pageWidth - this.margin - lw)} 18 Tm`);
      pageCmds.push(`(${escapePdfText(pageLabel)}) Tj`);
      pageCmds.push('ET');
    });

    // Assemble valid PDF 1.4 objects
    const objects: string[] = [];
    const catalogId = 1;
    const pagesId = 2;
    const f1Id = 3;
    const f2Id = 4;

    const pageIds: number[] = [];
    let nextId = 5;
    for (let i = 0; i < totalPages; i += 1) {
      pageIds.push(nextId);
      nextId += 2; // page obj + content stream obj
    }

    objects.push(`${catalogId} 0 obj << /Type /Catalog /Pages ${pagesId} 0 R >> endobj`);
    objects.push(`${pagesId} 0 obj << /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >> endobj`);
    objects.push(`${f1Id} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`);
    objects.push(`${f2Id} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj`);

    this.pages.forEach((cmds, idx) => {
      const pId = pageIds[idx];
      const cId = pId + 1;
      const stream = cmds.join('\n');
      objects.push(
        `${pId} 0 obj << /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Contents ${cId} 0 R /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> >> endobj`,
      );
      objects.push(
        `${cId} 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
      );
    });

    let body = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(body, 'utf8'));
      body += `${obj}\n`;
    }

    const xrefOffset = Buffer.byteLength(body, 'utf8');
    body += `xref\n0 ${objects.length + 1}\n`;
    body += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i += 1) {
      body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    body += `trailer << /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(body, 'utf8');
  }
}
