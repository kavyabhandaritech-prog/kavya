// Flattens simple edits (text, highlights, boxes, freehand ink) onto PDF pages with pdf-lib.
// Edit coordinates are in "view space": PDF points measured from the top-left of the page as
// it is displayed (after the page's /Rotate and crop box are applied), which is what pdf.js renders.
import { BlendMode, LineCapStyle, PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { toWinAnsiSafe } from "./pdf-table";

export type PdfEdit =
  | { kind: "text"; page: number; x: number; y: number; text: string; size: number; color: string }
  | { kind: "highlight"; page: number; x: number; y: number; w: number; h: number; color: string }
  | {
      kind: "box";
      page: number;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      width: number;
    }
  | { kind: "ink"; page: number; points: [number, number][]; color: string; width: number };

/** Line spacing for multi-line text edits, in ems. */
export const TEXT_LINE_HEIGHT = 1.2;

export interface PageGeometry {
  box: { x: number; y: number; width: number; height: number };
  rotation: number;
}

/** Maps a view-space point (top-left origin, y down) to PDF user space for a page. */
export function viewToPdfPoint(vx: number, vy: number, g: PageGeometry): { x: number; y: number } {
  const { x, y, width: w, height: h } = g.box;
  switch (((g.rotation % 360) + 360) % 360) {
    case 90:
      return { x: x + vy, y: y + vx };
    case 180:
      return { x: x + w - vx, y: y + vy };
    case 270:
      return { x: x + w - vy, y: y + h - vx };
    default:
      return { x: x + vx, y: y + h - vy };
  }
}

/** Displayed page size in points (width/height swap for 90/270 rotation). */
export function viewSize(g: PageGeometry): { width: number; height: number } {
  const r = ((g.rotation % 360) + 360) % 360;
  return r === 90 || r === 270
    ? { width: g.box.height, height: g.box.width }
    : { width: g.box.width, height: g.box.height };
}

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export async function applyPdfEdits(
  pdfBytes: Uint8Array,
  edits: PdfEdit[],
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string }> {
  if (edits.length === 0) return { ok: false, error: "Add at least one edit first." };
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  } catch {
    return {
      ok: false,
      error: "Couldn't open this PDF. If it's password-protected, unlock it first.",
    };
  }
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  for (const e of edits) {
    const page = pages[e.page - 1];
    if (!page) continue;
    const cb = page.getCropBox();
    const g: PageGeometry = { box: cb, rotation: page.getRotation().angle };
    const color = hexToRgb(e.color);
    const rot = degrees(((g.rotation % 360) + 360) % 360);
    if (e.kind === "text") {
      // (x, y) is the top-left of the text block; each line's baseline sits 0.85 em below its top.
      e.text
        .replace(/\r/g, "")
        .split("\n")
        .forEach((rawLine, i) => {
          const line = toWinAnsiSafe(rawLine);
          if (!line.trim()) return;
          const base = viewToPdfPoint(e.x, e.y + e.size * (0.85 + TEXT_LINE_HEIGHT * i), g);
          page.drawText(line, { x: base.x, y: base.y, size: e.size, font, color, rotate: rot });
        });
    } else if (e.kind === "highlight" || e.kind === "box") {
      const a = viewToPdfPoint(e.x, e.y, g);
      const b = viewToPdfPoint(e.x + e.w, e.y + e.h, g);
      const rect = {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      };
      if (e.kind === "highlight")
        page.drawRectangle({ ...rect, color, opacity: 0.4, blendMode: BlendMode.Multiply });
      else page.drawRectangle({ ...rect, borderColor: color, borderWidth: e.width });
    } else {
      const pts = e.points.map(([vx, vy]) => viewToPdfPoint(vx, vy, g));
      if (pts.length === 1) {
        page.drawCircle({ x: pts[0]!.x, y: pts[0]!.y, size: e.width / 2, color });
      }
      for (let i = 1; i < pts.length; i++) {
        page.drawLine({
          start: pts[i - 1]!,
          end: pts[i]!,
          thickness: e.width,
          color,
          lineCap: LineCapStyle.Round,
        });
      }
    }
  }
  const bytes = await doc.save({ useObjectStreams: true });
  return { ok: true, bytes, pageCount: doc.getPageCount() };
}
