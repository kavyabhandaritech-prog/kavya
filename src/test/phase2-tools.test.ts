import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { buildDocxFromPages, convertDocxToPdf, parseDocxArchive } from "@/lib/calc/docx-tools";
import {
  computePassportSheetLayout,
  computeResizedDimensions,
  formatAspectRatio,
  inspectImageBytes,
} from "@/lib/calc/image-tools";
import { protectPdfBuffer } from "@/lib/calc/pdf-protect";
import {
  createSampleMultiPagePdf,
  evaluateCompressionResult,
  imagesToPdf,
  loadPdfSafely,
  mergePdfBuffers,
  numberPdfPages,
  parsePageRanges,
  passportSheetToPdf,
  reorderAndRotatePdf,
  splitOrExtractPdf,
  watermarkPdf,
} from "@/lib/calc/pdf-tools";

// Minimal valid 1x1 PNG (transparent)
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x02, 0x00,
  0x00, 0x05, 0x00, 0x01, 0x7a, 0x5e, 0xab, 0x3f, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);

describe("Phase 2 PDF Utilities (Merge, Split, Rotate, Watermark, Numbering, Image2PDF)", () => {
  it("merges multi-page PDFs cleanly and rejects empty/corrupted PDFs", async () => {
    const a = await createSampleMultiPagePdf("Doc A", 2);
    const b = await createSampleMultiPagePdf("Doc B", 3);
    const merged = await mergePdfBuffers([
      { name: "a.pdf", bytes: a },
      { name: "b.pdf", bytes: b },
    ]);
    expect(merged.ok).toBe(true);
    if (merged.ok) {
      expect(merged.totalPages).toBe(5);
      const check = await loadPdfSafely(merged.bytes, "merged.pdf");
      expect(check.ok).toBe(true);
      if (check.ok) expect(check.pageCount).toBe(5);
    }

    const emptyErr = await mergePdfBuffers([
      { name: "a.pdf", bytes: a },
      { name: "empty.pdf", bytes: new Uint8Array(0) },
    ]);
    expect(emptyErr.ok).toBe(false);

    const corruptErr = await mergePdfBuffers([
      { name: "a.pdf", bytes: a },
      { name: "bad.pdf", bytes: new TextEncoder().encode("not a pdf") },
    ]);
    expect(corruptErr.ok).toBe(false);
  });

  it("splits custom ranges into separate PDFs and validates out-of-range tokens", async () => {
    const src = await createSampleMultiPagePdf("Split Test", 5);
    const parsed = parsePageRanges("1-2, 4-5", 5, { splitOnCommaAsSeparateFiles: true });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const split = await splitOrExtractPdf(src, parsed.groups, "test.pdf");
    expect(split.ok).toBe(true);
    if (split.ok) {
      expect(split.files.length).toBe(2);
      expect(split.files[0]?.pageCount).toBe(2);
      expect(split.files[1]?.pageCount).toBe(2);
    }

    const badRange = parsePageRanges("1-9", 5);
    expect(badRange.ok).toBe(false);
  });

  it("reorders/rotates pages, adds watermarks, and numbers pages skipping cover", async () => {
    const src = await createSampleMultiPagePdf("Multi", 4);
    const reordered = await reorderAndRotatePdf(src, [
      { originalIndex: 3, rotateDeltaDeg: 90 },
      { originalIndex: 0, rotateDeltaDeg: 0 },
    ]);
    expect(reordered.ok).toBe(true);
    if (reordered.ok) expect(reordered.pageCount).toBe(2);

    const wm = await watermarkPdf(src, {
      text: "CONFIDENTIAL",
      fontSize: 40,
      opacity: 0.35,
      position: "center_diagonal",
      color: "blue",
    });
    expect(wm.ok).toBe(true);
    if (wm.ok) expect(wm.pageCount).toBe(4);

    const num = await numberPdfPages(src, {
      position: "bottom_center",
      startNumber: 1,
      fontSize: 11,
      excludeFirstPage: true,
      format: "x_of_n",
    });
    expect(num.ok).toBe(true);
    if (num.ok) {
      expect(num.pageCount).toBe(4);
      expect(num.numberedPages).toBe(3);
    }
  });

  it("evaluates compression honestly when output shrinks or grows", () => {
    const shrunk = evaluateCompressionResult(1000, 600, null);
    expect(shrunk.shrank).toBe(true);
    expect(shrunk.savedPercent).toBe(40);

    const grew = evaluateCompressionResult(1000, 1200, null);
    expect(grew.shrank).toBe(false);
    expect(grew.honestSummary).toMatch(/larger/i);
  });

  it("embeds PNG images cleanly into A4/Fit PDFs and passport sheets", async () => {
    const pdfRes = await imagesToPdf(
      [
        { name: "one.png", mime: "image/png", bytes: TINY_PNG },
        { name: "two.png", mime: "image/png", bytes: TINY_PNG },
      ],
      { pageSize: "a4", orientation: "portrait", marginPt: 24 },
    );
    expect(pdfRes.ok).toBe(true);
    if (pdfRes.ok) expect(pdfRes.pageCount).toBe(2);

    const sheetLayout = computePassportSheetLayout({
      paperWidthMm: 101.6,
      paperHeightMm: 152.4,
      photoWidthMm: 35,
      photoHeightMm: 45,
      gapMm: 4,
      marginMm: 6,
      requestedCopies: 6,
    });
    expect("error" in sheetLayout).toBe(false);
    if (!("error" in sheetLayout)) {
      const sheetPdf = await passportSheetToPdf(
        { name: "photo.png", mime: "image/png", bytes: TINY_PNG },
        sheetLayout,
        true,
      );
      const loaded = await PDFDocument.load(sheetPdf);
      expect(loaded.getPageCount()).toBe(1);
    }
  });
});

describe("Phase 2 PDF Password Protection (ISO 32000-1 RC4-128)", () => {
  it("encrypts PDFs so pdf-lib and pdfjs-dist require the password to decrypt", async () => {
    const src = await createSampleMultiPagePdf("Secret Audit", 2);
    const protectedRes = await protectPdfBuffer(src, {
      userPassword: "nexora-open-123",
      ownerPassword: "nexora-owner-456",
      permissions: { allowPrinting: true, allowCopying: false, allowModifying: false },
    });
    expect(protectedRes.ok).toBe(true);
    if (!protectedRes.ok) return;

    // pdf-lib refuses encrypted PDF without credentials
    const loadUnprotected = await loadPdfSafely(protectedRes.bytes, "protected.pdf");
    expect(loadUnprotected.ok).toBe(false);
    if (!loadUnprotected.ok) expect(loadUnprotected.reason).toBe("encrypted");

    // Verify pdfjs-dist rejects wrong/missing password and unlocks with correct password
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    await expect(
      pdfjs.getDocument({ data: new Uint8Array(protectedRes.bytes), verbosity: 0 }).promise,
    ).rejects.toThrow();

    const task = pdfjs.getDocument({
      data: new Uint8Array(protectedRes.bytes),
      password: "nexora-open-123",
      verbosity: 0,
    });
    const opened = await task.promise;
    expect(opened.numPages).toBe(2);
    const pg1 = await opened.getPage(1);
    const tc = await pg1.getTextContent();
    const joined = tc.items.map((it) => ("str" in it ? it.str : "")).join(" ");
    expect(joined).toContain("Secret Audit");
    await opened.cleanup();
    await task.destroy();
  });

  it("rejects empty passwords cleanly", async () => {
    const src = await createSampleMultiPagePdf("Doc", 1);
    const res = await protectPdfBuffer(src, { userPassword: "", ownerPassword: "" });
    expect(res.ok).toBe(false);
  });
});

describe("Phase 2 Word (.docx) <-> PDF Conversion", () => {
  it("builds valid .docx archives and converts .docx with tables & paragraphs into PDF", async () => {
    const docxBytes = await buildDocxFromPages(
      [
        {
          pageNumber: 1,
          paragraphs: [
            { text: "Quarterly Audit Summary", isHeading: true },
            { text: "All vendor invoices reconciled cleanly across GSTR-2B.", isHeading: false },
          ],
        },
        {
          pageNumber: 2,
          paragraphs: [{ text: "Page Two Appendix", isHeading: true }],
        },
      ],
      { title: "NEXORA Report", insertPageBreaks: true },
    );

    const parsed = await parseDocxArchive(docxBytes, "report.docx");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.paragraphCount).toBeGreaterThanOrEqual(3);
    }

    const pdfOut = await convertDocxToPdf(docxBytes, "report.docx", "A4");
    expect(pdfOut.ok).toBe(true);
    if (pdfOut.ok) {
      expect(pdfOut.pageCount).toBeGreaterThanOrEqual(1);
      const check = await loadPdfSafely(pdfOut.bytes, "report.pdf");
      expect(check.ok).toBe(true);
    }
  });

  it("handles .docx tables and rejects invalid non-docx zip files gracefully", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Invoice Table</w:t></w:r></w:p>
        <w:tbl>
          <w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Amount</w:t></w:r></w:p></w:tc></w:tr>
          <w:tr><w:tc><w:p><w:r><w:t>Audit Fee</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>25000</w:t></w:r></w:p></w:tc></w:tr>
        </w:tbl>
      </w:body></w:document>`,
    );
    const tableDocx = await zip.generateAsync({ type: "uint8array" });
    const conv = await convertDocxToPdf(tableDocx, "table.docx");
    expect(conv.ok).toBe(true);
    if (conv.ok) expect(conv.parsed.tableCount).toBe(1);

    const invalid = await convertDocxToPdf(new Uint8Array([1, 2, 3]), "broken.docx");
    expect(invalid.ok).toBe(false);
  });
});

describe("Phase 2 Image Inspection, Resize & Passport Layout Math", () => {
  it("detects PNG binary dimensions, alpha channel, and computes simplified aspect ratio", () => {
    const info = inspectImageBytes(TINY_PNG, "pixel.png");
    expect(info.format).toBe("PNG");
    expect(info.width).toBe(1);
    expect(info.height).toBe(1);
    expect(info.hasAlphaHint).toBe(true);
    expect(info.aspectRatioLabel).toBe("1:1");

    expect(formatAspectRatio(1920, 1080).label).toBe("16:9");
  });

  it("maintains aspect ratio when resizing on either axis", () => {
    const resizedW = computeResizedDimensions(1920, 1080, "width", 960, true);
    expect(resizedW).toEqual({ width: 960, height: 540 });

    const resizedH = computeResizedDimensions(1920, 1080, "height", 720, true);
    expect(resizedH).toEqual({ width: 1280, height: 720 });
  });

  it("computes printable passport photo grid fit and flags oversized dimensions", () => {
    const fit = computePassportSheetLayout({
      paperWidthMm: 101.6,
      paperHeightMm: 152.4,
      photoWidthMm: 35,
      photoHeightMm: 45,
      gapMm: 4,
      marginMm: 4,
    });
    expect("error" in fit).toBe(false);
    if (!("error" in fit)) {
      expect(fit.cols).toBe(2);
      expect(fit.rows).toBe(3);
      expect(fit.maxCopies).toBe(6);
      expect(fit.positionsMm.length).toBe(6);
    }

    const tighterMargin = computePassportSheetLayout({
      paperWidthMm: 101.6,
      paperHeightMm: 152.4,
      photoWidthMm: 35,
      photoHeightMm: 45,
      gapMm: 4,
      marginMm: 6,
    });
    expect("error" in tighterMargin).toBe(false);
    if (!("error" in tighterMargin)) {
      expect(tighterMargin.cols).toBe(2);
      expect(tighterMargin.rows).toBe(2);
      expect(tighterMargin.maxCopies).toBe(4);
    }

    const invalid = computePassportSheetLayout({
      paperWidthMm: 100,
      paperHeightMm: 100,
      photoWidthMm: 120,
      photoHeightMm: 120,
      gapMm: 2,
      marginMm: 5,
    });
    expect("error" in invalid).toBe(true);
  });
});
