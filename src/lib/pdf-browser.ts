// Client-only PDF.js, Tesseract.js OCR, and JSZip helpers.
// Uses dynamic imports so SSR never evaluates browser worker/canvas APIs.

import { PDFDocument } from "pdf-lib";
import type { PdfTextToken, StatementInputLine } from "./calc/bank-statement";
import type { PositionedText } from "./calc/pdf-table";
import { evaluateCompressionResult, type CompressionEvaluation } from "./calc/pdf-tools";

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  return pdfjs;
}

export class PdfAccessError extends Error {
  readonly code: "encrypted" | "corrupted";
  constructor(code: "encrypted" | "corrupted", message: string) {
    super(message);
    this.code = code;
  }
}

async function openPdfJsDocument(fileBytes: Uint8Array, fileLabel: string) {
  const pdfjs = await getPdfJs();
  const copy = new Uint8Array(fileBytes);
  const task = pdfjs.getDocument({ data: copy });
  try {
    const pdf = await task.promise;
    return { task, pdf };
  } catch (err) {
    void task.destroy().catch(() => {});
    const msg = err instanceof Error ? err.message : String(err);
    const name = err instanceof Error ? err.name : "";
    if (/password/i.test(msg) || /password/i.test(name) || /encrypt/i.test(msg)) {
      throw new PdfAccessError(
        "encrypted",
        `"${fileLabel}" is password-protected. Browser tools cannot unlock encrypted PDFs without the password—please save an unprotected copy using your password and upload again.`,
      );
    }
    throw new PdfAccessError(
      "corrupted",
      `Could not parse "${fileLabel}". Make sure it is a valid, uncorrupted PDF.`,
    );
  }
}

function preprocessCanvasForOcr(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] ?? 255;
    const g = d[i + 1] ?? 255;
    const b = d[i + 2] ?? 255;
    // Slight contrast boost on grayscale to crisp up scanned bank statement digits
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const adjusted = lum < 170 ? Math.max(0, lum * 0.72) : Math.min(255, lum * 1.08);
    d[i] = adjusted;
    d[i + 1] = adjusted;
    d[i + 2] = adjusted;
  }
  ctx.putImageData(img, 0, 0);
}

export interface ExtractStatementProgress {
  stage: string;
  page: number;
  totalPages: number;
}

/**
 * Extracts coordinate-aligned text lines from a PDF using PDF.js, automatically falling
 * back to browser-local Tesseract OCR on scanned pages with sparse embedded text.
 */
export async function extractPdfStatementLines(
  fileBytes: Uint8Array,
  fileLabel: string,
  options: {
    runOcrOnEmptyPages: boolean;
    forceOcr?: boolean;
    onProgress?: (p: ExtractStatementProgress) => void;
  },
): Promise<{ lines: StatementInputLine[]; pageCount: number; ocrPages: number }> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const totalPages = pdf.numPages;
  const allLines: StatementInputLine[] = [];
  let ocrPages = 0;
  let ocrWorker: Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>> | null = null;

  try {
    for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
      options.onProgress?.({
        stage: `Reading page ${pageNo} of ${totalPages}...`,
        page: pageNo,
        totalPages,
      });
      const page = await pdf.getPage(pageNo);

      let pageTextLines: StatementInputLine[] = [];
      let nonSpaceChars = 0;

      if (!options.forceOcr) {
        const tc = await page.getTextContent();
        type PositionedItem = { x: number; y: number; text: string };
        const items: PositionedItem[] = [];
        for (const raw of tc.items) {
          if ("str" in raw && typeof raw.str === "string") {
            const cleaned = raw.str.replace(/\s+/g, " ").trim();
            if (!cleaned) continue;
            nonSpaceChars += cleaned.replace(/\s+/g, "").length;
            const tr = raw.transform as number[];
            items.push({ x: tr[4] ?? 0, y: tr[5] ?? 0, text: cleaned });
          }
        }

        // Group items by visual row Y coordinate (descending Y = top to bottom)
        items.sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));
        const rows: { y: number; tokens: PdfTextToken[] }[] = [];
        for (const it of items) {
          const last = rows[rows.length - 1];
          if (last && Math.abs(last.y - it.y) <= 3.5) {
            last.tokens.push({ x: it.x, text: it.text });
          } else {
            rows.push({ y: it.y, tokens: [{ x: it.x, text: it.text }] });
          }
        }

        pageTextLines = rows.map((r) => {
          const sortedTokens = [...r.tokens].sort((a, b) => a.x - b.x);
          return {
            page: pageNo,
            text: sortedTokens.map((t) => t.text).join(" "),
            tokens: sortedTokens,
            source: "pdf_text" as const,
          };
        });
      }

      const needsOcr =
        options.forceOcr === true || (options.runOcrOnEmptyPages && nonSpaceChars < 30);
      if (needsOcr) {
        ocrPages++;
        options.onProgress?.({
          stage: `Running local OCR on page ${pageNo} of ${totalPages}...`,
          page: pageNo,
          totalPages,
        });
        if (!ocrWorker) {
          const { createWorker } = await import("tesseract.js");
          ocrWorker = await createWorker("eng");
        }
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        await page.render({ canvas, viewport }).promise;
        preprocessCanvasForOcr(canvas);

        const rec = await ocrWorker.recognize(canvas, undefined, { blocks: true, text: true });
        const ocrLines: StatementInputLine[] = [];
        const blocks = rec.data.blocks ?? [];
        for (const blk of blocks) {
          for (const para of blk.paragraphs) {
            for (const ln of para.lines) {
              const t = ln.text.replace(/\s+/g, " ").trim();
              if (!t) continue;
              ocrLines.push({
                page: pageNo,
                text: t,
                source: "ocr",
                ocrConfidence: ln.confidence,
              });
            }
          }
        }
        if (ocrLines.length === 0 && rec.data.text) {
          for (const rawLine of rec.data.text.split(/\r?\n/)) {
            const t = rawLine.trim();
            if (!t) continue;
            ocrLines.push({
              page: pageNo,
              text: t,
              source: "ocr",
              ocrConfidence: rec.data.confidence,
            });
          }
        }
        allLines.push(...ocrLines);
      } else {
        allLines.push(...pageTextLines);
      }
    }
  } finally {
    if (ocrWorker) {
      await ocrWorker.terminate();
    }
    await pdf.cleanup();
    await task.destroy();
  }

  return { lines: allLines, pageCount: totalPages, ocrPages };
}

export interface RenderedPdfThumbnail {
  pageNumber: number; // 1-indexed
  dataUrl: string;
  width: number;
  height: number;
}

export async function renderPdfThumbnails(
  fileBytes: Uint8Array,
  fileLabel: string,
  options: {
    scale?: number;
    maxPages?: number;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<{ thumbnails: RenderedPdfThumbnail[]; totalPages: number }> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const totalPages = pdf.numPages;
  const limit = Math.min(totalPages, options.maxPages ?? 80);
  const scale = options.scale ?? 0.4;
  const thumbnails: RenderedPdfThumbnail[] = [];

  try {
    for (let p = 1; p <= limit; p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      await page.render({ canvas, viewport }).promise;
      thumbnails.push({
        pageNumber: p,
        dataUrl: canvas.toDataURL("image/jpeg", 0.72),
        width: Math.round(viewport.width),
        height: Math.round(viewport.height),
      });
      options.onProgress?.(p, limit);
    }
  } finally {
    await pdf.cleanup();
    await task.destroy();
  }

  return { thumbnails, totalPages };
}

/**
 * Re-renders PDF pages as calibrated JPEG streams into a fresh PDFDocument for scanned/heavy PDFs.
 * Evaluates exact output bytes honestly so the caller never overstates savings.
 */
export async function compressPdfRasterized(
  fileBytes: Uint8Array,
  fileLabel: string,
  opts: {
    dpiScale: number; // e.g., 1.4 for balanced, 1.0 for high compression
    jpegQuality: number; // 0.35 .. 0.9
    targetBytes: number | null;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<{ bytes: Uint8Array; evaluation: CompressionEvaluation }> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const outDoc = await PDFDocument.create();

  try {
    const total = pdf.numPages;
    for (let p = 1; p <= total; p++) {
      const page = await pdf.getPage(p);
      const baseViewport = page.getViewport({ scale: 1.0 });
      const renderViewport = page.getViewport({ scale: opts.dpiScale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      await page.render({ canvas, viewport: renderViewport }).promise;

      const jpgBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", opts.jpegQuality),
      );
      if (!jpgBlob) throw new Error(`Failed to encode page ${p} image.`);
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpgBytes);

      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });
      opts.onProgress?.(p, total);
    }
  } finally {
    await pdf.cleanup();
    await task.destroy();
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  return {
    bytes: outBytes,
    evaluation: evaluateCompressionResult(
      fileBytes.byteLength,
      outBytes.byteLength,
      opts.targetBytes,
    ),
  };
}

export async function buildZipFromFiles(
  files: { name: string; bytes: Uint8Array }[],
): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.name, f.bytes);
  }
  return await zip.generateAsync({ type: "blob" });
}

export interface RenderedPdfImageFile {
  pageNumber: number;
  name: string;
  mime: "image/png" | "image/jpeg";
  bytes: Uint8Array;
  width: number;
  height: number;
}

export async function renderPdfPagesToImages(
  fileBytes: Uint8Array,
  fileLabel: string,
  opts: {
    pageNumbers: number[]; // 1-indexed
    format: "png" | "jpeg";
    dpiScale: number; // e.g., 1 = 72dpi, 2.08 = 150dpi, 2.78 = 200dpi, 4.16 = 300dpi
    jpegQuality?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<RenderedPdfImageFile[]> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const baseName = fileLabel.replace(/\.pdf$/i, "") || "page";
  const mime = opts.format === "png" ? ("image/png" as const) : ("image/jpeg" as const);
  const ext = opts.format === "png" ? "png" : "jpg";
  const out: RenderedPdfImageFile[] = [];

  try {
    const validPages = opts.pageNumbers.filter((p) => p >= 1 && p <= pdf.numPages);
    for (let i = 0; i < validPages.length; i++) {
      const pNo = validPages[i]!;
      const page = await pdf.getPage(pNo);
      const viewport = page.getViewport({ scale: opts.dpiScale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvas, viewport }).promise;

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), mime, opts.jpegQuality ?? 0.92),
      );
      if (!blob) throw new Error(`Could not encode page ${pNo}.`);
      out.push({
        pageNumber: pNo,
        name: `${baseName}-page-${String(pNo).padStart(2, "0")}.${ext}`,
        mime,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        width: canvas.width,
        height: canvas.height,
      });
      opts.onProgress?.(i + 1, validPages.length);
    }
  } finally {
    await pdf.cleanup();
    await task.destroy();
  }

  return out;
}

export interface ExtractedTextPage {
  pageNumber: number;
  text: string;
  charCount: number;
  likelyScanned: boolean;
}

export async function extractPdfTextByPage(
  fileBytes: Uint8Array,
  fileLabel: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{
  totalPages: number;
  pages: ExtractedTextPage[];
  combinedText: string;
  emptyPageCount: number;
}> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const pages: ExtractedTextPage[] = [];
  let emptyPageCount = 0;

  try {
    const totalPages = pdf.numPages;
    for (let p = 1; p <= totalPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      type Span = { x: number; y: number; text: string };
      const spans: Span[] = [];
      for (const raw of tc.items) {
        if ("str" in raw && typeof raw.str === "string") {
          const cleaned = raw.str.replace(/\s+/g, " ").trim();
          if (!cleaned) continue;
          const tr = raw.transform as number[];
          spans.push({ x: tr[4] ?? 0, y: tr[5] ?? 0, text: cleaned });
        }
      }
      spans.sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));
      const rows: { y: number; texts: string[] }[] = [];
      for (const s of spans) {
        const last = rows[rows.length - 1];
        if (last && Math.abs(last.y - s.y) <= 3.5) last.texts.push(s.text);
        else rows.push({ y: s.y, texts: [s.text] });
      }
      const text = rows
        .map((r) => r.texts.join(" "))
        .join("\n")
        .trim();
      const nonSpace = text.replace(/\s+/g, "").length;
      const likelyScanned = nonSpace < 25;
      if (likelyScanned) emptyPageCount++;
      pages.push({ pageNumber: p, text, charCount: nonSpace, likelyScanned });
      onProgress?.(p, totalPages);
    }

    const combinedText = pages
      .map(
        (pg) =>
          `--- Page ${pg.pageNumber} ---\n${pg.text || "[No selectable text found — scanned page requires OCR]"}`,
      )
      .join("\n\n");

    return { totalPages, pages, combinedText, emptyPageCount };
  } finally {
    await pdf.cleanup();
    await task.destroy();
  }
}

export async function extractPdfStructuredParagraphs(
  fileBytes: Uint8Array,
  fileLabel: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{
  totalPages: number;
  emptyPageCount: number;
  pages: { pageNumber: number; paragraphs: { text: string; isHeading: boolean }[] }[];
}> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const pages: { pageNumber: number; paragraphs: { text: string; isHeading: boolean }[] }[] = [];
  let emptyPageCount = 0;

  try {
    const totalPages = pdf.numPages;
    for (let p = 1; p <= totalPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      type Span = { x: number; y: number; h: number; text: string };
      const spans: Span[] = [];
      for (const raw of tc.items) {
        if ("str" in raw && typeof raw.str === "string") {
          const cleaned = raw.str.replace(/\s+/g, " ").trim();
          if (!cleaned) continue;
          const tr = raw.transform as number[];
          const height = Math.abs(tr[3] ?? tr[0] ?? 10);
          spans.push({ x: tr[4] ?? 0, y: tr[5] ?? 0, h: height, text: cleaned });
        }
      }

      if (spans.length === 0) {
        emptyPageCount++;
        pages.push({ pageNumber: p, paragraphs: [] });
        onProgress?.(p, totalPages);
        continue;
      }

      const avgSize = spans.reduce((acc, s) => acc + s.h, 0) / Math.max(1, spans.length);

      spans.sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));
      const lines: { y: number; size: number; text: string }[] = [];
      for (const s of spans) {
        const last = lines[lines.length - 1];
        if (last && Math.abs(last.y - s.y) <= 3.5) {
          last.text = `${last.text} ${s.text}`;
          last.size = Math.max(last.size, s.h);
        } else {
          lines.push({ y: s.y, size: s.h, text: s.text });
        }
      }

      // Group close consecutive lines of similar non-heading size into paragraphs
      const paragraphs: { text: string; isHeading: boolean }[] = [];
      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i]!;
        const isHeading = ln.size >= avgSize * 1.24 && ln.text.length < 120;
        const prevLine = i > 0 ? lines[i - 1]! : null;
        const gap = prevLine ? Math.abs(prevLine.y - ln.y) : 999;
        const prevPara = paragraphs[paragraphs.length - 1];

        if (prevPara && !prevPara.isHeading && !isHeading && gap <= ln.size * 1.75) {
          prevPara.text = `${prevPara.text} ${ln.text}`;
        } else {
          paragraphs.push({ text: ln.text, isHeading });
        }
      }

      pages.push({ pageNumber: p, paragraphs });
      onProgress?.(p, totalPages);
    }

    return { totalPages, emptyPageCount, pages };
  } finally {
    await pdf.cleanup();
    await task.destroy();
  }
}

/** Positioned text runs per page, for table extraction (PDF to Excel). */
export async function extractPdfPositionedText(
  fileBytes: Uint8Array,
  fileLabel: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ pageNumber: number; items: PositionedText[] }[]> {
  const { task, pdf } = await openPdfJsDocument(fileBytes, fileLabel);
  const out: { pageNumber: number; items: PositionedText[] }[] = [];
  try {
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const items: PositionedText[] = [];
      for (const raw of tc.items) {
        if (!("str" in raw) || typeof raw.str !== "string" || !raw.str.trim()) continue;
        const tr = raw.transform as number[];
        items.push({
          x: tr[4] ?? 0,
          y: tr[5] ?? 0,
          w: typeof raw.width === "number" ? raw.width : raw.str.length * 5,
          h: Math.abs(
            typeof raw.height === "number" && raw.height > 0 ? raw.height : (tr[3] ?? 10),
          ),
          text: raw.str,
        });
      }
      out.push({ pageNumber: p, items });
      page.cleanup();
      onProgress?.(p, pdf.numPages);
    }
    return out;
  } finally {
    await pdf.cleanup();
    await task.destroy();
  }
}
