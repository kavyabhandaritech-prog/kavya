// Table helpers for PDF ⇄ Excel conversion.
// - pdfTextToTable: turns positioned text (from pdf.js) into rows and columns.
// - sheetsToPdf: draws spreadsheet grids as paginated PDF tables with pdf-lib.
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

/** A run of text on a PDF page. x/y are the bottom-left in PDF points (y grows upwards). */
export interface PositionedText {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

export type TableCell = string | number;

/**
 * Converts "1,23,456.78", "(500)", "-1,000", "500.00 Cr" style text to a number.
 * Returns null when the text is not a plain amount (dates, codes, words stay as text).
 */
export function parseTableNumber(raw: string): number | null {
  let s = raw
    .trim()
    .replace(/[₹$]/g, "")
    .replace(/^Rs\.?\s*/i, "")
    .trim();
  if (!s) return null;
  let sign = 1;
  if (/^\(.*\)$/.test(s)) {
    sign = -1;
    s = s.slice(1, -1).trim();
  }
  if (/\s*Dr\.?$/i.test(s)) s = s.replace(/\s*Dr\.?$/i, "");
  else if (/\s*Cr\.?$/i.test(s)) s = s.replace(/\s*Cr\.?$/i, "");
  if (s.startsWith("-")) {
    sign *= -1;
    s = s.slice(1).trim();
  }
  // Digits with optional Indian or Western thousand separators and decimals.
  if (!/^\d{1,3}(,\d{2,3})*(\.\d+)?$|^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  // Keep IDs with leading zeros (e.g. account numbers) as text.
  if (/^0\d/.test(s.replace(/,/g, ""))) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? sign * n : null;
}

interface Chunk {
  x0: number;
  x1: number;
  text: string;
}

/**
 * Groups positioned text into a table.
 * 1. Items on the same baseline (within half a line height) form a row.
 * 2. Items in a row separated by a gap wider than `gapPt` become separate cells.
 * 3. Column boundaries are the x ranges that no multi-cell row covers, so a
 *    right-aligned amount column stays one column even if its left edges vary.
 */
export function pdfTextToTable(
  items: PositionedText[],
  options: { gapPt?: number; convertNumbers?: boolean } = {},
): TableCell[][] {
  const gap = options.gapPt ?? 6;
  const convert = options.convertNumbers ?? true;
  const clean = items
    .map((i) => ({ ...i, text: i.text.replace(/\s+/g, " ") }))
    .filter((i) => i.text.trim() !== "");
  if (clean.length === 0) return [];

  // 1. rows, top of page first
  clean.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PositionedText[][] = [];
  for (const it of clean) {
    const row = rows[rows.length - 1];
    const ref = row?.[0];
    const tol = Math.max(2, Math.min(it.h || 10, ref?.h || 10) * 0.5);
    if (row && ref && Math.abs(ref.y - it.y) <= tol) row.push(it);
    else rows.push([it]);
  }

  // 2. chunks inside each row
  const rowChunks: Chunk[][] = rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const chunks: Chunk[] = [];
    for (const it of row) {
      const last = chunks[chunks.length - 1];
      const x1 = it.x + Math.max(it.w, 0);
      if (last && it.x - last.x1 <= gap) {
        const joiner =
          it.x - last.x1 > 0.8 && !last.text.endsWith(" ") && !it.text.startsWith(" ") ? " " : "";
        last.text += joiner + it.text;
        last.x1 = Math.max(last.x1, x1);
      } else {
        chunks.push({ x0: it.x, x1, text: it.text });
      }
    }
    for (const c of chunks) c.text = c.text.trim();
    return chunks;
  });

  // 3. column bands from multi-cell rows (fall back to all rows)
  const tableRows = rowChunks.filter((r) => r.length >= 2);
  const source = tableRows.length > 0 ? tableRows : rowChunks;
  const spans = source.flat().map((c) => [c.x0, c.x1] as [number, number]);
  spans.sort((a, b) => a[0] - b[0]);
  const bands: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = bands[bands.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else bands.push([a, b]);
  }
  const colOf = (c: Chunk) => {
    const mid = (c.x0 + c.x1) / 2;
    let best = 0;
    let bestDist = Infinity;
    bands.forEach(([a, b], i) => {
      const d = mid < a ? a - mid : mid > b ? mid - b : 0;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  };

  const width = Math.max(1, bands.length);
  return rowChunks.map((chunks) => {
    const out: string[] = Array.from({ length: width }, () => "");
    for (const c of chunks) {
      const i = colOf(c);
      out[i] = out[i] ? `${out[i]} ${c.text}` : c.text;
    }
    // trim trailing empty columns
    let end = out.length;
    while (end > 1 && out[end - 1] === "") end--;
    return out.slice(0, end).map((t) => {
      if (!convert) return t;
      const n = parseTableNumber(t);
      return n === null ? t : n;
    });
  });
}

/** Standard PDF fonts only cover Windows-1252; map common symbols and drop the rest. */
export function toWinAnsiSafe(text: string): string {
  return text
    .replace(/₹/g, "Rs.")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[\t\r\n]+/g, " ")
    .replace(/[^\x20-\x7e\u00a1-\u00ff\u20ac\u2022\u2122]/g, "?");
}

export interface SheetForPdf {
  name: string;
  rows: string[][];
  /** Column indexes whose values should be right-aligned (numbers). */
  numericCols?: Set<number>;
}

export interface SheetsToPdfOptions {
  pageSize: "A4" | "Letter" | "Legal";
  orientation: "portrait" | "landscape";
  gridlines: boolean;
  /** Shrink text so every column fits the page width. */
  fitToWidth: boolean;
  /** Repeat the first row at the top of every page. */
  repeatHeader: boolean;
  fontSize?: number;
}

const PAGE_PT = { A4: [595.28, 841.89], Letter: [612, 792], Legal: [612, 1008] } as const;

/** Truncates text with "…" (drawn as "...") so it fits in maxWidth. */
function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(`${text.slice(0, mid)}...`, size) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? "" : `${text.slice(0, lo)}...`;
}

/** Draws each sheet as a table, paginating rows (and splitting wide sheets across pages when not fitting to width). */
export async function sheetsToPdf(
  sheets: SheetForPdf[],
  options: SheetsToPdfOptions,
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string }> {
  const usable = sheets
    .map((s) => ({ ...s, rows: s.rows.map((r) => r.map((c) => toWinAnsiSafe(String(c ?? "")))) }))
    .filter((s) => s.rows.some((r) => r.some((c) => c.trim() !== "")));
  if (usable.length === 0) return { ok: false, error: "The workbook has no data to print." };

  const doc = await PDFDocument.create();
  doc.setProducer("NEXORA");
  doc.setCreator("NEXORA Excel to PDF");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [pw, ph] = PAGE_PT[options.pageSize];
  const [W, H] = options.orientation === "landscape" ? [ph, pw] : [pw, ph];
  const margin = 36;
  const baseSize = options.fontSize ?? 9;
  const pad = 3;
  const maxColWidth = 220;

  for (const sheet of usable) {
    const nCols = Math.max(...sheet.rows.map((r) => r.length));
    // trim trailing empty rows
    let lastRow = sheet.rows.length;
    while (lastRow > 0 && sheet.rows[lastRow - 1]!.every((c) => c.trim() === "")) lastRow--;
    const rows = sheet.rows
      .slice(0, lastRow)
      .map((r) => Array.from({ length: nCols }, (_, i) => r[i] ?? ""));

    // natural widths at base size
    const natural = Array.from({ length: nCols }, (_, c) =>
      Math.min(
        maxColWidth,
        Math.max(
          18,
          ...rows.map(
            (r, ri) => (ri === 0 ? bold : font).widthOfTextAtSize(r[c]!, baseSize) + pad * 2,
          ),
        ),
      ),
    );
    const avail = W - margin * 2;
    const total = natural.reduce((a, b) => a + b, 0);
    const scale = options.fitToWidth && total > avail ? avail / total : 1;
    const size = Math.max(4, baseSize * scale);
    const widths = natural.map((w) => w * scale);
    const rowH = size + pad * 2 + 1;

    // column groups that fit on one page width
    const groups: number[][] = [];
    let cur: number[] = [];
    let acc = 0;
    widths.forEach((w, i) => {
      if (cur.length > 0 && acc + w > avail) {
        groups.push(cur);
        cur = [];
        acc = 0;
      }
      cur.push(i);
      acc += Math.min(w, avail);
    });
    if (cur.length) groups.push(cur);

    const titleH = 18;
    for (const cols of groups) {
      let ri = 0;
      let first = true;
      while (ri < rows.length) {
        const page = doc.addPage([W, H]);
        let y = H - margin;
        page.drawText(fitText(first ? sheet.name : `${sheet.name} (continued)`, bold, 11, avail), {
          x: margin,
          y: y - 11,
          size: 11,
          font: bold,
          color: rgb(0.1, 0.1, 0.1),
        });
        y -= titleH;
        first = false;
        const drawRow = (r: string[], isHeader: boolean) => {
          let x = margin;
          if (isHeader)
            page.drawRectangle({
              x,
              y: y - rowH,
              width: cols.reduce((a, c) => a + Math.min(widths[c]!, avail), 0),
              height: rowH,
              color: rgb(0.93, 0.94, 0.96),
            });
          for (const c of cols) {
            const w = Math.min(widths[c]!, avail);
            const f = isHeader ? bold : font;
            const t = fitText(r[c]!, f, size, w - pad * 2);
            const right = !isHeader && sheet.numericCols?.has(c);
            const tx = right ? x + w - pad - f.widthOfTextAtSize(t, size) : x + pad;
            if (t)
              page.drawText(t, {
                x: tx,
                y: y - pad - size * 0.85,
                size,
                font: f,
                color: rgb(0.1, 0.1, 0.1),
              });
            if (options.gridlines)
              page.drawRectangle({
                x,
                y: y - rowH,
                width: w,
                height: rowH,
                borderColor: rgb(0.75, 0.77, 0.8),
                borderWidth: 0.5,
              });
            x += w;
          }
          y -= rowH;
        };
        if (ri > 0 && options.repeatHeader && rows[0]) drawRow(rows[0], true);
        while (ri < rows.length && y - rowH >= margin) {
          drawRow(rows[ri]!, ri === 0 && options.repeatHeader);
          ri++;
        }
      }
    }
  }
  const bytes = await doc.save({ useObjectStreams: true });
  return { ok: true, bytes, pageCount: doc.getPageCount() };
}
