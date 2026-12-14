import {
  PDFDocument,
  StandardFonts,
  clip,
  degrees,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
} from "pdf-lib";
import { round2 } from "./numbers";

export interface PageRangeParseOk {
  ok: true;
  groups: number[][]; // 0-indexed page indices per output file
  flatPages: number[];
}

export interface PageRangeParseErr {
  ok: false;
  error: string;
}

/**
 * Parses 1-indexed range strings like "1-3, 5, 7-9" into 0-indexed page groups.
 * Semicolons separate distinct split files when in range-groups mode (e.g. "1-2; 3-5").
 */
export function parsePageRanges(
  input: string,
  totalPages: number,
  options: { splitOnCommaAsSeparateFiles?: boolean } = {},
): PageRangeParseOk | PageRangeParseErr {
  if (totalPages <= 0) return { ok: false, error: "PDF has no pages." };
  const raw = input.trim();
  if (!raw)
    return { ok: false, error: `Enter page numbers or ranges between 1 and ${totalPages}.` };

  const groupStrings = options.splitOnCommaAsSeparateFiles
    ? raw
        .split(/[;,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : raw.includes(";")
      ? raw
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
      : [raw];

  if (groupStrings.length === 0) {
    return { ok: false, error: "Enter at least one valid page range." };
  }

  const groups: number[][] = [];
  const flatPages: number[] = [];

  for (const grpStr of groupStrings) {
    const parts = grpStr
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      return { ok: false, error: `Empty range group "${grpStr}".` };
    }
    const groupIndices: number[] = [];
    for (const part of parts) {
      const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        if (start < 1 || end > totalPages) {
          return { ok: false, error: `Range "${part}" is outside 1–${totalPages}.` };
        }
        if (start > end) {
          return { ok: false, error: `Invalid descending range "${part}" (start must be <= end).` };
        }
        for (let p = start; p <= end; p++) {
          groupIndices.push(p - 1);
          flatPages.push(p - 1);
        }
      } else if (/^\d+$/.test(part)) {
        const p = Number(part);
        if (p < 1 || p > totalPages) {
          return { ok: false, error: `Page ${p} is outside 1–${totalPages}.` };
        }
        groupIndices.push(p - 1);
        flatPages.push(p - 1);
      } else {
        return { ok: false, error: `Unrecognized page token "${part}". Use formats like 1-3, 5.` };
      }
    }
    groups.push(groupIndices);
  }

  return { ok: true, groups, flatPages };
}

/** Splits 1..totalPages into fixed-size 0-indexed page groups. */
export function buildFixedSplitRanges(totalPages: number, pagesPerSplit: number): number[][] {
  if (totalPages <= 0 || pagesPerSplit <= 0) return [];
  const step = Math.max(1, Math.floor(pagesPerSplit));
  const groups: number[][] = [];
  for (let start = 0; start < totalPages; start += step) {
    const grp: number[] = [];
    for (let p = start; p < Math.min(totalPages, start + step); p++) grp.push(p);
    groups.push(grp);
  }
  return groups;
}

export interface CompressionEvaluation {
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savedPercent: number;
  shrank: boolean;
  targetBytes: number | null;
  targetMet: boolean | null;
  honestSummary: string;
}

/**
 * Evaluates actual PDF compression output honestly — never claims a target was met
 * unless compressedBytes <= targetBytes, and explicitly warns if output grew.
 */
export function evaluateCompressionResult(
  originalBytes: number,
  compressedBytes: number,
  targetBytes: number | null = null,
): CompressionEvaluation {
  const savedBytes = originalBytes - compressedBytes;
  const savedPercent = originalBytes > 0 ? round2((savedBytes / originalBytes) * 100) : 0;
  const shrank = compressedBytes < originalBytes;
  const targetMet = targetBytes !== null && targetBytes > 0 ? compressedBytes <= targetBytes : null;

  let honestSummary: string;
  if (!shrank) {
    honestSummary =
      compressedBytes === originalBytes
        ? "File size remained unchanged (0% saved). This PDF is already compact."
        : `Compressed output (${formatFileBytes(compressedBytes)}) is larger than the original (${formatFileBytes(originalBytes)}). Keep the original file or choose a lower DPI scan compression mode.`;
  } else if (targetMet === false && targetBytes !== null) {
    honestSummary = `Reduced by ${savedPercent}% to ${formatFileBytes(compressedBytes)}, but did NOT reach the target of ${formatFileBytes(targetBytes)}. Try High Compression mode or a lower quality setting.`;
  } else if (targetMet === true && targetBytes !== null) {
    honestSummary = `Reduced by ${savedPercent}% to ${formatFileBytes(compressedBytes)} (within your ${formatFileBytes(targetBytes)} target).`;
  } else {
    honestSummary = `Reduced by ${savedPercent}% (saved ${formatFileBytes(savedBytes)}).`;
  }

  return {
    originalBytes,
    compressedBytes,
    savedBytes,
    savedPercent,
    shrank,
    targetBytes,
    targetMet,
    honestSummary,
  };
}

export function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type PdfLoadResult =
  | { ok: true; doc: PDFDocument; pageCount: number }
  | { ok: false; reason: "encrypted" | "corrupted"; message: string };

export async function loadPdfSafely(
  bytes: Uint8Array,
  fileLabel = "this PDF",
): Promise<PdfLoadResult> {
  if (!bytes || bytes.byteLength === 0) {
    return {
      ok: false,
      reason: "corrupted",
      message: `"${fileLabel}" is empty (0 bytes) and cannot be processed.`,
    };
  }
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    const pageCount = doc.getPageCount();
    if (pageCount === 0) {
      return {
        ok: false,
        reason: "corrupted",
        message: `"${fileLabel}" contains 0 pages and cannot be processed.`,
      };
    }
    return { ok: true, doc, pageCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(msg)) {
      return {
        ok: false,
        reason: "encrypted",
        message: `"${fileLabel}" is password-protected/encrypted. Browser tools cannot unlock encrypted PDFs without your authorized password—please open it with its password, save/print an unprotected copy, and re-upload.`,
      };
    }
    return {
      ok: false,
      reason: "corrupted",
      message: `Could not read "${fileLabel}". Check that it is a valid, uncorrupted PDF file.`,
    };
  }
}

export async function mergePdfBuffers(
  inputs: { name: string; bytes: Uint8Array }[],
): Promise<{ ok: true; bytes: Uint8Array; totalPages: number } | { ok: false; error: string }> {
  if (inputs.length < 2) {
    return { ok: false, error: "Select at least 2 PDF files to merge." };
  }
  const merged = await PDFDocument.create();
  let totalPages = 0;

  for (const item of inputs) {
    const loaded = await loadPdfSafely(item.bytes, item.name);
    if (!loaded.ok) return { ok: false, error: loaded.message };
    const indices = loaded.doc.getPageIndices();
    const copied = await merged.copyPages(loaded.doc, indices);
    for (const page of copied) merged.addPage(page);
    totalPages += indices.length;
  }

  const outBytes = await merged.save({ useObjectStreams: true });
  return { ok: true, bytes: outBytes, totalPages };
}

export async function splitOrExtractPdf(
  bytes: Uint8Array,
  groups: number[][],
  baseName: string,
): Promise<
  | { ok: true; files: { name: string; bytes: Uint8Array; pageCount: number }[] }
  | { ok: false; error: string }
> {
  if (groups.length === 0) return { ok: false, error: "No pages selected." };
  const loaded = await loadPdfSafely(bytes, baseName);
  if (!loaded.ok) return { ok: false, error: loaded.message };

  const cleanBase = baseName.replace(/\.pdf$/i, "") || "document";
  const files: { name: string; bytes: Uint8Array; pageCount: number }[] = [];

  for (let i = 0; i < groups.length; i++) {
    const indices = groups[i]!;
    if (indices.length === 0) continue;
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(loaded.doc, indices);
    for (const page of copied) outDoc.addPage(page);
    const outBytes = await outDoc.save({ useObjectStreams: true });
    const suffix =
      groups.length === 1
        ? `extracted-${indices
            .map((idx) => idx + 1)
            .slice(0, 4)
            .join("_")}${indices.length > 4 ? "_etc" : ""}`
        : `part-${String(i + 1).padStart(2, "0")}`;
    files.push({
      name: `${cleanBase}-${suffix}.pdf`,
      bytes: outBytes,
      pageCount: indices.length,
    });
  }

  return { ok: true, files };
}

export interface PageTransformOp {
  originalIndex: number; // 0-indexed page in source PDF
  rotateDeltaDeg: number;
}

export async function reorderAndRotatePdf(
  bytes: Uint8Array,
  ops: PageTransformOp[],
  fileLabel = "PDF",
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string }> {
  if (ops.length === 0)
    return { ok: false, error: "At least one page must remain in the output PDF." };
  const loaded = await loadPdfSafely(bytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };

  const total = loaded.pageCount;
  for (const op of ops) {
    if (op.originalIndex < 0 || op.originalIndex >= total) {
      return {
        ok: false,
        error: `Invalid page reference ${op.originalIndex + 1} for ${total}-page PDF.`,
      };
    }
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    loaded.doc,
    ops.map((o) => o.originalIndex),
  );
  copied.forEach((page, idx) => {
    const delta = ops[idx]!.rotateDeltaDeg;
    if (delta !== 0) {
      const existing = page.getRotation().angle;
      const normalized = (((existing + delta) % 360) + 360) % 360;
      page.setRotation(degrees(normalized));
    }
    outDoc.addPage(page);
  });

  const outBytes = await outDoc.save({ useObjectStreams: true });
  return { ok: true, bytes: outBytes, pageCount: ops.length };
}

export async function compressPdfLossless(
  bytes: Uint8Array,
  targetBytes: number | null = null,
  fileLabel = "PDF",
): Promise<
  { ok: true; bytes: Uint8Array; evaluation: CompressionEvaluation } | { ok: false; error: string }
> {
  const loaded = await loadPdfSafely(bytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };

  // Strip verbose document metadata and rebuild with compressed object streams
  const cleanDoc = await PDFDocument.create();
  const copied = await cleanDoc.copyPages(loaded.doc, loaded.doc.getPageIndices());
  for (const p of copied) cleanDoc.addPage(p);
  cleanDoc.setProducer("NEXORA");
  cleanDoc.setCreator("NEXORA");

  const outBytes = await cleanDoc.save({ useObjectStreams: true, addDefaultPage: false });
  return {
    ok: true,
    bytes: outBytes,
    evaluation: evaluateCompressionResult(bytes.byteLength, outBytes.byteLength, targetBytes),
  };
}

/** Creates a realistic 2-page HDFC-style bank statement PDF in memory for instant user testing. */
export async function createSampleBankStatementPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const bold = await doc.embedFont(StandardFonts.CourierBold);

  const page1 = doc.addPage([595, 842]);
  const linesP1 = [
    { text: "HDFC BANK LTD - STATEMENT OF ACCOUNT", isBold: true, size: 12 },
    {
      text: "Account No: XXXX0048192045   Period: 01/04/2025 to 15/04/2025",
      isBold: false,
      size: 9,
    },
    { text: "Opening Balance: 2,50,000.00 Cr", isBold: true, size: 9 },
    { text: "", isBold: false, size: 9 },
  ];
  let y = 795;
  for (const l of linesP1) {
    if (l.text)
      page1.drawText(l.text, {
        x: 35,
        y,
        size: l.size,
        font: l.isBold ? bold : font,
        color: rgb(0.1, 0.1, 0.1),
      });
    y -= 18;
  }

  const drawRow = (
    pg: typeof page1,
    yPos: number,
    cols: [string, string, string, string, string, string],
    isHead = false,
  ) => {
    const xs = [35, 105, 290, 375, 445, 515];
    cols.forEach((c, idx) => {
      if (c)
        pg.drawText(c, {
          x: xs[idx]!,
          y: yPos,
          size: 8,
          font: isHead ? bold : font,
          color: rgb(0.1, 0.1, 0.1),
        });
    });
  };

  drawRow(
    page1,
    y,
    ["Date", "Narration", "Chq./Ref.No.", "Withdrawal", "Deposit", "Closing Balance"],
    true,
  );
  y -= 18;
  drawRow(page1, y, [
    "02/04/2025",
    "NEFT CR-BHARAT TRADERS",
    "UTR504029182",
    "",
    "85,000.00",
    "3,35,000.00",
  ]);
  y -= 16;
  drawRow(page1, y, [
    "04/04/2025",
    "CHQ PAID-OFFICE RENT APR",
    "CHQ004128",
    "32,000.00",
    "",
    "3,03,000.00",
  ]);
  y -= 16;
  drawRow(page1, y, [
    "07/04/2025",
    "UPI/CLOUD HOSTING INV",
    "UPI50981122",
    "4,720.00",
    "",
    "2,98,280.00",
  ]);

  const page2 = doc.addPage([595, 842]);
  let y2 = 795;
  drawRow(
    page2,
    y2,
    ["Date", "Narration", "Chq./Ref.No.", "Withdrawal", "Deposit", "Closing Balance"],
    true,
  );
  y2 -= 18;
  drawRow(page2, y2, [
    "10/04/2025",
    "GST PMT-06 TAX CHALLAN",
    "REF88776655",
    "18,450.00",
    "",
    "2,79,830.00",
  ]);
  y2 -= 16;
  drawRow(page2, y2, [
    "14/04/2025",
    "IMPS CR-SUNRISE ENT",
    "IMPS7744110",
    "",
    "45,000.00",
    "3,24,830.00",
  ]);
  y2 -= 24;
  page2.drawText("Closing Balance: 3,24,830.00 Cr", {
    x: 35,
    y: y2,
    size: 9,
    font: bold,
    color: rgb(0.1, 0.1, 0.1),
  });

  return await doc.save();
}

/** Creates a simple multi-page PDF locally for testing PDF Merge / Split / Rotate / Compress. */
export async function createSampleMultiPagePdf(title: string, pageCount = 4): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const body = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([595, 842]);
    page.drawRectangle({ x: 40, y: 740, width: 515, height: 60, color: rgb(0.94, 0.96, 0.99) });
    page.drawText(`${title} — Page ${i} of ${pageCount}`, {
      x: 56,
      y: 765,
      size: 18,
      font: bold,
      color: rgb(0.12, 0.18, 0.38),
    });
    page.drawText(`Sample working paper generated locally in NEXORA.`, {
      x: 56,
      y: 700,
      size: 12,
      font: body,
      color: rgb(0.25, 0.25, 0.25),
    });
    page.drawText(`Use this PDF to test Merge, Split, Extract, Rotate, Reorder, and Compress.`, {
      x: 56,
      y: 678,
      size: 11,
      font: body,
      color: rgb(0.4, 0.4, 0.4),
    });
  }

  return await doc.save();
}

export type WatermarkPosition =
  "center_diagonal" | "top_left" | "top_right" | "bottom_left" | "bottom_right" | "tiled";

export interface PdfWatermarkOptions {
  text: string;
  fontSize: number;
  opacity: number; // 0.05 .. 1.0
  position: WatermarkPosition;
  color: "slate" | "blue" | "red";
  /** Image watermark (PNG/JPG). When set, it is used instead of the text. */
  image?: { bytes: Uint8Array; mime: "image/png" | "image/jpeg" } | undefined;
  /** Image width as a fraction of the page width (0.05–1). */
  imageScale?: number;
  /** Rotation in degrees, counter-clockwise. Defaults: 45 for diagonal, 35 tiled, 0 corners. */
  rotation?: number;
}

/** Bottom-left origin that makes a w×h box rotated by deg (around its centre) sit centred on (cx, cy). */
export function rotatedOrigin(
  cx: number,
  cy: number,
  w: number,
  h: number,
  deg: number,
): { x: number; y: number } {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { x: cx - (w / 2) * cos + (h / 2) * sin, y: cy - (w / 2) * sin - (h / 2) * cos };
}

/** Centre point for a watermark of size w×h at a position (corners keep a 28 pt pad). */
export function watermarkCentres(
  pageW: number,
  pageH: number,
  w: number,
  h: number,
  position: WatermarkPosition,
): { x: number; y: number }[] {
  const pad = 28;
  switch (position) {
    case "top_left":
      return [{ x: pad + w / 2, y: pageH - pad - h / 2 }];
    case "top_right":
      return [{ x: pageW - pad - w / 2, y: pageH - pad - h / 2 }];
    case "bottom_left":
      return [{ x: pad + w / 2, y: pad + h / 2 }];
    case "bottom_right":
      return [{ x: pageW - pad - w / 2, y: pad + h / 2 }];
    case "tiled": {
      const out: { x: number; y: number }[] = [];
      const stepX = Math.max(150, w + 70);
      const stepY = Math.max(140, h + 70);
      for (let x = stepX / 2; x < pageW + stepX / 2; x += stepX)
        for (let y = stepY / 2; y < pageH + stepY / 2; y += stepY) out.push({ x, y });
      return out;
    }
    default:
      return [{ x: pageW / 2, y: pageH / 2 }];
  }
}

export async function watermarkPdf(
  pdfBytes: Uint8Array,
  options: PdfWatermarkOptions,
  fileLabel = "PDF",
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string }> {
  const text = options.text.trim();
  if (!options.image && !text)
    return { ok: false, error: "Enter watermark text or choose an image." };
  const loaded = await loadPdfSafely(pdfBytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };

  const opacity = Math.max(0.05, Math.min(1, options.opacity));
  const rotation =
    options.rotation ??
    (options.position === "center_diagonal" ? 45 : options.position === "tiled" ? 35 : 0);

  let image: Awaited<ReturnType<PDFDocument["embedPng"]>> | null = null;
  if (options.image) {
    try {
      image =
        options.image.mime === "image/png"
          ? await loaded.doc.embedPng(options.image.bytes)
          : await loaded.doc.embedJpg(options.image.bytes);
    } catch {
      return { ok: false, error: "Could not read the watermark image. Use a PNG or JPG file." };
    }
  }

  const font = await loaded.doc.embedFont(StandardFonts.HelveticaBold);
  const safeText = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
  const size = Math.max(8, Math.min(120, options.fontSize));
  const colorMap = {
    slate: rgb(0.28, 0.33, 0.41),
    blue: rgb(0.15, 0.39, 0.92),
    red: rgb(0.82, 0.16, 0.16),
  };
  const color = colorMap[options.color];

  for (const page of loaded.doc.getPages()) {
    const { width, height } = page.getSize();
    let w: number;
    let h: number;
    if (image) {
      w = width * Math.max(0.05, Math.min(1, options.imageScale ?? 0.4));
      h = (w * image.height) / image.width;
    } else {
      w = font.widthOfTextAtSize(safeText, size);
      h = size * 0.72; // cap height
    }
    for (const c of watermarkCentres(width, height, w, h, options.position)) {
      const o = rotatedOrigin(c.x, c.y, w, h, rotation);
      if (image) {
        page.drawImage(image, {
          x: o.x,
          y: o.y,
          width: w,
          height: h,
          opacity,
          rotate: degrees(rotation),
        });
      } else {
        page.drawText(safeText, {
          x: o.x,
          y: o.y,
          size,
          font,
          color,
          opacity,
          rotate: degrees(rotation),
        });
      }
    }
  }

  const outBytes = await loaded.doc.save({ useObjectStreams: true });
  return { ok: true, bytes: outBytes, pageCount: loaded.pageCount };
}

export type PageNumberPosition =
  "bottom_center" | "bottom_left" | "bottom_right" | "top_center" | "top_left" | "top_right";

export interface PdfPageNumberOptions {
  position: PageNumberPosition;
  startNumber: number;
  fontSize: number;
  excludeFirstPage: boolean;
  format: "numeric" | "page_x" | "x_of_n";
}

export async function numberPdfPages(
  pdfBytes: Uint8Array,
  options: PdfPageNumberOptions,
  fileLabel = "PDF",
): Promise<
  | { ok: true; bytes: Uint8Array; pageCount: number; numberedPages: number }
  | { ok: false; error: string }
> {
  const loaded = await loadPdfSafely(pdfBytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };

  const font = await loaded.doc.embedFont(StandardFonts.Helvetica);
  const size = Math.max(7, Math.min(36, options.fontSize));
  const pages = loaded.doc.getPages();
  const totalPages = pages.length;
  const startNum = Math.max(1, Math.floor(options.startNumber));
  let numberedPages = 0;

  pages.forEach((page, idx) => {
    if (options.excludeFirstPage && idx === 0) return;
    const offset = options.excludeFirstPage ? idx - 1 : idx;
    const displayNum = startNum + offset;
    const totalDisplay = startNum + (options.excludeFirstPage ? totalPages - 2 : totalPages - 1);
    const label =
      options.format === "numeric"
        ? String(displayNum)
        : options.format === "page_x"
          ? `Page ${displayNum}`
          : `${displayNum} / ${Math.max(displayNum, totalDisplay)}`;

    const { width, height } = page.getSize();
    const labelW = font.widthOfTextAtSize(label, size);
    const margin = 24;

    let x = (width - labelW) / 2;
    if (options.position.endsWith("left")) x = margin;
    else if (options.position.endsWith("right")) x = Math.max(margin, width - margin - labelW);

    const y = options.position.startsWith("top") ? height - margin - size : margin;
    page.drawText(label, { x, y, size, font, color: rgb(0.18, 0.22, 0.28) });
    numberedPages++;
  });

  const outBytes = await loaded.doc.save({ useObjectStreams: true });
  return { ok: true, bytes: outBytes, pageCount: totalPages, numberedPages };
}

export interface PdfReadyImageInput {
  name: string;
  mime: "image/jpeg" | "image/png";
  bytes: Uint8Array;
}

export type ImageFitMode = "contain" | "cover" | "original";

export interface ImageToPdfOptions {
  pageSize: "a4" | "letter" | "legal" | "fit";
  orientation: "portrait" | "landscape";
  marginPt?: number;
  /** contain = fit to page, cover = fill page (cropped), original = actual size at 96 dpi. */
  fit?: ImageFitMode;
}

export const PDF_MARGIN_PRESETS = { none: 0, small: 18, medium: 36, large: 72 } as const;
export type PdfMarginPreset = keyof typeof PDF_MARGIN_PRESETS;

/** Where to draw an image inside the printable box. Pure, so it can be tested. */
export function computeImagePlacement(
  imgW: number,
  imgH: number,
  box: { x: number; y: number; width: number; height: number },
  fit: ImageFitMode,
): { x: number; y: number; width: number; height: number; scaledDown: boolean } {
  let scale: number;
  let scaledDown = false;
  if (fit === "cover") {
    scale = Math.max(box.width / imgW, box.height / imgH);
  } else if (fit === "original") {
    scale = 0.75; // CSS px (96 dpi) → PDF points (72 dpi)
    const fitScale = Math.min(box.width / imgW, box.height / imgH);
    if (scale > fitScale) {
      scale = fitScale;
      scaledDown = true;
    }
  } else {
    scale = Math.min(box.width / imgW, box.height / imgH);
  }
  const width = imgW * scale;
  const height = imgH * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
    scaledDown,
  };
}

/** Safe download name: strips path/illegal characters and ensures a single extension. */
export function sanitizeDownloadName(input: string, ext: string, fallback: string): string {
  const extRe = new RegExp(`\\.${ext}$`, "i");
  const base = input
    .trim()
    .replace(extRe, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, 120);
  return `${base || fallback}.${ext}`;
}

export function sanitizePdfFileName(input: string, fallback = "images-combined"): string {
  return sanitizeDownloadName(input, "pdf", fallback);
}

/** "report.pdf" → "report-merged" style default names for downloads. */
export function suggestedName(sourceName: string, suffix: string): string {
  return `${sourceName.replace(/\.[a-z0-9]+$/i, "")}${suffix ? `-${suffix}` : ""}`;
}

export async function imagesToPdf(
  images: PdfReadyImageInput[],
  options: ImageToPdfOptions,
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string }> {
  if (images.length === 0) {
    return { ok: false, error: "Add at least one JPG, PNG, or WebP image." };
  }

  const doc = await PDFDocument.create();
  doc.setProducer("NEXORA");
  doc.setCreator("NEXORA Image to PDF");

  const margin = Math.max(0, Math.min(72, options.marginPt ?? 24));

  for (const item of images) {
    let embedded;
    try {
      embedded =
        item.mime === "image/png" ? await doc.embedPng(item.bytes) : await doc.embedJpg(item.bytes);
    } catch {
      return {
        ok: false,
        error: `Could not embed "${item.name}" into PDF. Ensure it is a valid image file.`,
      };
    }

    if (options.pageSize === "fit") {
      const w = Math.max(72, embedded.width);
      const h = Math.max(72, embedded.height);
      const page = doc.addPage([w, h]);
      page.drawImage(embedded, { x: 0, y: 0, width: w, height: h });
      continue;
    }

    const baseDims: [number, number] =
      options.pageSize === "letter"
        ? [612, 792]
        : options.pageSize === "legal"
          ? [612, 1008]
          : [595.28, 841.89];

    const pageDims: [number, number] =
      options.orientation === "landscape" ? [baseDims[1], baseDims[0]] : baseDims;

    const page = doc.addPage(pageDims);
    const availW = Math.max(32, pageDims[0] - margin * 2);
    const availH = Math.max(32, pageDims[1] - margin * 2);
    const box = {
      x: (pageDims[0] - availW) / 2,
      y: (pageDims[1] - availH) / 2,
      width: availW,
      height: availH,
    };
    const fit = options.fit ?? "contain";
    const place = computeImagePlacement(embedded.width, embedded.height, box, fit);
    if (fit === "cover") {
      // Clip to the printable box so the cropped overflow doesn't spill into the margins.
      page.pushOperators(
        pushGraphicsState(),
        rectangle(box.x, box.y, box.width, box.height),
        clip(),
        endPath(),
      );
      page.drawImage(embedded, place);
      page.pushOperators(popGraphicsState());
    } else {
      page.drawImage(embedded, place);
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  return { ok: true, bytes: outBytes, pageCount: doc.getPageCount() };
}

export async function passportSheetToPdf(
  photo: PdfReadyImageInput,
  layout: {
    paperWidthMm: number;
    paperHeightMm: number;
    photoWidthMm: number;
    photoHeightMm: number;
    positionsMm: { xMm: number; yMm: number }[];
  },
  showCutMarks = true,
): Promise<Uint8Array> {
  const mmToPt = 72 / 25.4;
  const pageW = layout.paperWidthMm * mmToPt;
  const pageH = layout.paperHeightMm * mmToPt;
  const photoW = layout.photoWidthMm * mmToPt;
  const photoH = layout.photoHeightMm * mmToPt;

  const doc = await PDFDocument.create();
  doc.setProducer("NEXORA");
  doc.setCreator("NEXORA Passport Photo Sheet Maker");

  const page = doc.addPage([pageW, pageH]);
  const embedded =
    photo.mime === "image/png" ? await doc.embedPng(photo.bytes) : await doc.embedJpg(photo.bytes);

  for (const pos of layout.positionsMm) {
    const xPt = pos.xMm * mmToPt;
    const yPt = pageH - (pos.yMm + layout.photoHeightMm) * mmToPt;
    page.drawImage(embedded, { x: xPt, y: yPt, width: photoW, height: photoH });
    if (showCutMarks) {
      page.drawRectangle({
        x: xPt,
        y: yPt,
        width: photoW,
        height: photoH,
        borderColor: rgb(0.75, 0.78, 0.82),
        borderWidth: 0.5,
      });
    }
  }

  return await doc.save({ useObjectStreams: true });
}

type PdfOpResult =
  { ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string };

/** Deletes the given 1-based page numbers. At least one page must remain. */
export async function removePdfPages(
  pdfBytes: Uint8Array,
  pagesToRemove: number[],
  fileLabel = "PDF",
): Promise<PdfOpResult> {
  const loaded = await loadPdfSafely(pdfBytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };
  const unique = [...new Set(pagesToRemove)].filter((p) => p >= 1 && p <= loaded.pageCount);
  if (unique.length === 0) return { ok: false, error: "Select at least one page to remove." };
  if (unique.length >= loaded.pageCount)
    return { ok: false, error: "You can't remove every page. Keep at least one." };
  for (const p of unique.sort((a, b) => b - a)) loaded.doc.removePage(p - 1);
  const bytes = await loaded.doc.save({ useObjectStreams: true });
  return { ok: true, bytes, pageCount: loaded.doc.getPageCount() };
}

/** Adds a clockwise rotation (90/180/270) to each listed page, keyed by 1-based page number. */
export async function rotatePdfPages(
  pdfBytes: Uint8Array,
  rotations: Record<number, number>,
  fileLabel = "PDF",
): Promise<PdfOpResult> {
  const loaded = await loadPdfSafely(pdfBytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };
  const pages = loaded.doc.getPages();
  let changed = 0;
  for (const [key, delta] of Object.entries(rotations)) {
    const page = pages[Number(key) - 1];
    const d = ((delta % 360) + 360) % 360;
    if (!page || d === 0) continue;
    page.setRotation(degrees((page.getRotation().angle + d) % 360));
    changed++;
  }
  if (changed === 0) return { ok: false, error: "Choose a rotation for at least one page." };
  const bytes = await loaded.doc.save({ useObjectStreams: true });
  return { ok: true, bytes, pageCount: loaded.pageCount };
}

export interface CropMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const MM_TO_PT = 72 / 25.4;

/** Crops pages by trimming margins (mm) off each side; sets the crop box so nothing is destroyed. */
export async function cropPdf(
  pdfBytes: Uint8Array,
  margins: CropMarginsMm,
  pageNumbers: number[] | "all",
  fileLabel = "PDF",
): Promise<PdfOpResult> {
  const loaded = await loadPdfSafely(pdfBytes, fileLabel);
  if (!loaded.ok) return { ok: false, error: loaded.message };
  const m = {
    top: Math.max(0, margins.top) * MM_TO_PT,
    right: Math.max(0, margins.right) * MM_TO_PT,
    bottom: Math.max(0, margins.bottom) * MM_TO_PT,
    left: Math.max(0, margins.left) * MM_TO_PT,
  };
  if (m.top + m.right + m.bottom + m.left === 0)
    return { ok: false, error: "Enter at least one margin to crop." };
  const pages = loaded.doc.getPages();
  const targets = pageNumbers === "all" ? pages.map((_, i) => i + 1) : pageNumbers;
  for (const n of targets) {
    const page = pages[n - 1];
    if (!page) continue;
    const box = page.getCropBox();
    const w = box.width - m.left - m.right;
    const h = box.height - m.top - m.bottom;
    if (w < 36 || h < 36)
      return {
        ok: false,
        error: `Margins are too large for page ${n}; less than 12 mm would remain.`,
      };
    page.setCropBox(box.x + m.left, box.y + m.bottom, w, h);
    page.setTrimBox(box.x + m.left, box.y + m.bottom, w, h);
  }
  const bytes = await loaded.doc.save({ useObjectStreams: true });
  return { ok: true, bytes, pageCount: loaded.pageCount };
}
