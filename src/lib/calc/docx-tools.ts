import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export interface DocxParagraphBlock {
  kind: "heading1" | "heading2" | "heading3" | "paragraph" | "list_item";
  text: string;
  bold?: boolean;
  italic?: boolean;
  listMarker?: string;
}

export interface DocxTableBlock {
  kind: "table";
  rows: string[][];
}

export interface DocxImageBlock {
  kind: "image";
  mime: "image/png" | "image/jpeg";
  bytes: Uint8Array;
  alt?: string;
}

export type DocxBlock = DocxParagraphBlock | DocxTableBlock | DocxImageBlock;

export interface ParsedDocxResult {
  blocks: DocxBlock[];
  unsupportedNotes: string[];
  paragraphCount: number;
  tableCount: number;
  imageCount: number;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeTextForPdfWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u20B9/g, "Rs.")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function extractTagTexts(xmlSnippet: string): string {
  const parts: string[] = [];
  const regex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xmlSnippet)) !== null) {
    if (m[0].startsWith("<w:tab")) parts.push("  ");
    else if (m[0].startsWith("<w:br")) parts.push("\n");
    else parts.push(decodeXmlEntities(m[1] ?? ""));
  }
  return parts.join("");
}

/** Parses a DOCX archive into headings, paragraphs, list items, tables, and embedded PNG/JPEG images. */
export async function parseDocxArchive(
  docxBytes: Uint8Array,
  fileLabel = "document.docx",
): Promise<{ ok: true; data: ParsedDocxResult } | { ok: false; error: string }> {
  if (!docxBytes || docxBytes.byteLength === 0) {
    return { ok: false, error: `"${fileLabel}" is empty (0 bytes).` };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(docxBytes);
  } catch {
    return { ok: false, error: `"${fileLabel}" is not a valid .docx archive.` };
  }

  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    return {
      ok: false,
      error: `"${fileLabel}" does not contain word/document.xml (legacy binary .doc files must be saved as .docx first).`,
    };
  }

  const docXml = await docFile.async("string");
  const relsXml = (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";

  const relMap = new Map<string, string>();
  const relRegex = /<Relationship\b[^>]*>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relRegex.exec(relsXml)) !== null) {
    const tag = relMatch[0];
    const id = /\bId="([^"]+)"/.exec(tag)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(tag)?.[1];
    if (id && target) relMap.set(id, target);
  }

  const unsupportedNotes: string[] = [];
  if (/<w:drawing\b[^>]*>[\s\S]*?<c:chart/.test(docXml) || zip.file(/word\/charts\//).length > 0) {
    unsupportedNotes.push("Embedded charts/SmartArt diagrams are omitted in browser conversion.");
  }
  if (zip.file("word/footnotes.xml") || zip.file("word/comments.xml")) {
    unsupportedNotes.push("Word comments/footnotes are not rendered in the PDF body.");
  }

  const bodyMatch = /<w:body>([\s\S]*?)<\/w:body>/.exec(docXml);
  const bodyXml = bodyMatch ? (bodyMatch[1] ?? docXml) : docXml;

  // Walk top-level <w:p> and <w:tbl> inside <w:body>
  const blocks: DocxBlock[] = [];
  let paragraphCount = 0;
  let tableCount = 0;
  let imageCount = 0;

  let pos = 0;
  while (pos < bodyXml.length) {
    const nextP = bodyXml.indexOf("<w:p", pos);
    const nextTbl = bodyXml.indexOf("<w:tbl", pos);
    if (nextP === -1 && nextTbl === -1) break;

    const useTbl = nextTbl !== -1 && (nextP === -1 || nextTbl < nextP);
    if (useTbl) {
      const endTbl = bodyXml.indexOf("</w:tbl>", nextTbl);
      if (endTbl === -1) break;
      const tblXml = bodyXml.slice(nextTbl, endTbl + "</w:tbl>".length);
      pos = endTbl + "</w:tbl>".length;

      const rows: string[][] = [];
      const rowRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
      let rm: RegExpExecArray | null;
      while ((rm = rowRegex.exec(tblXml)) !== null) {
        const rowContent = rm[1] ?? "";
        const cells: string[] = [];
        const cellRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
        let cm: RegExpExecArray | null;
        while ((cm = cellRegex.exec(rowContent)) !== null) {
          const cellParaTexts: string[] = [];
          const cellPRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
          let pm: RegExpExecArray | null;
          while ((pm = cellPRegex.exec(cm[1] ?? "")) !== null) {
            const txt = extractTagTexts(pm[1] ?? "").trim();
            if (txt) cellParaTexts.push(txt);
          }
          cells.push(cellParaTexts.join(" "));
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        blocks.push({ kind: "table", rows });
        tableCount++;
      }
    } else {
      // Ensure we matched <w:p> or <w:p ...> and not <w:pPr>
      const afterTagChar = bodyXml[nextP + 4];
      if (afterTagChar !== ">" && afterTagChar !== " " && afterTagChar !== "/") {
        pos = nextP + 4;
        continue;
      }
      const selfClose = bodyXml.indexOf("/>", nextP);
      const openEnd = bodyXml.indexOf(">", nextP);
      if (openEnd === -1) break;
      if (selfClose !== -1 && selfClose < openEnd) {
        pos = selfClose + 2;
        continue;
      }
      const endP = bodyXml.indexOf("</w:p>", openEnd);
      if (endP === -1) break;
      const pXml = bodyXml.slice(openEnd + 1, endP);
      pos = endP + "</w:p>".length;

      // Check embedded blip images inside this paragraph
      const blipRegex = /r:embed="([^"]+)"/g;
      let bm: RegExpExecArray | null;
      while ((bm = blipRegex.exec(pXml)) !== null) {
        const relTarget = relMap.get(bm[1] ?? "");
        if (!relTarget) continue;
        const normalizedPath = relTarget.startsWith("/") ? relTarget.slice(1) : `word/${relTarget.replace(/^\.\//, "")}`;
        const media = zip.file(normalizedPath);
        if (!media) continue;
        const lower = normalizedPath.toLowerCase();
        if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
          const imgBytes = await media.async("uint8array");
          blocks.push({
            kind: "image",
            mime: lower.endsWith(".png") ? "image/png" : "image/jpeg",
            bytes: imgBytes,
          });
          imageCount++;
        } else {
          unsupportedNotes.push(`Skipped unsupported embedded image format (${normalizedPath.split(".").pop()}).`);
        }
      }

      const styleVal = /<w:pStyle\s+w:val="([^"]+)"/.exec(pXml)?.[1] ?? "";
      const isList = /<w:numPr\b/.test(pXml) || /List/i.test(styleVal);
      const hasBold = /<w:b(?:\s+w:val="1"|\s*\/>|>)/.test(pXml) && !/<w:b\s+w:val="0"/.test(pXml);
      const hasItalic = /<w:i(?:\s+w:val="1"|\s*\/>|>)/.test(pXml) && !/<w:i\s+w:val="0"/.test(pXml);
      const rawText = extractTagTexts(pXml).trim();

      if (rawText) {
        let kind: DocxParagraphBlock["kind"] = "paragraph";
        if (/^Heading1|Title/i.test(styleVal)) kind = "heading1";
        else if (/^Heading2|Subtitle/i.test(styleVal)) kind = "heading2";
        else if (/^Heading[3-6]/i.test(styleVal)) kind = "heading3";
        else if (isList) kind = "list_item";

        blocks.push({
          kind,
          text: rawText,
          bold: hasBold,
          italic: hasItalic,
          ...(isList ? { listMarker: "*" } : {}),
        });
        paragraphCount++;
      }
    }
  }

  return {
    ok: true,
    data: {
      blocks,
      unsupportedNotes: Array.from(new Set(unsupportedNotes)),
      paragraphCount,
      tableCount,
      imageCount,
    },
  };
}

function wrapTextToWidth(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = normalizeTextForPdfWinAnsi(text);
  const paragraphs = safe.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0] ?? "";
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i] ?? "";
      }
    }
    lines.push(current);
  }
  return lines;
}

export async function convertDocxToPdf(
  docxBytes: Uint8Array,
  fileLabel = "document.docx",
  pageSize: "A4" | "Letter" = "A4",
): Promise<
  | {
      ok: true;
      bytes: Uint8Array;
      pageCount: number;
      parsed: ParsedDocxResult;
    }
  | { ok: false; error: string }
> {
  const parsedRes = await parseDocxArchive(docxBytes, fileLabel);
  if (!parsedRes.ok) return parsedRes;
  const parsed = parsedRes.data;
  if (parsed.blocks.length === 0) {
    return {
      ok: false,
      error: `"${fileLabel}" contained no readable text, tables, or supported images.`,
    };
  }

  const doc = await PDFDocument.create();
  doc.setProducer("NEXORA");
  doc.setCreator("NEXORA Word to PDF");

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const dims: [number, number] = pageSize === "Letter" ? [612, 792] : [595.28, 841.89];
  const margin = 52;
  const maxWidth = dims[0] - margin * 2;
  let page = doc.addPage(dims);
  let y = dims[1] - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage(dims);
      y = dims[1] - margin;
    }
  };

  for (const blk of parsed.blocks) {
    if (blk.kind === "image") {
      try {
        const embedded = blk.mime === "image/png" ? await doc.embedPng(blk.bytes) : await doc.embedJpg(blk.bytes);
        const scale = Math.min(1, maxWidth / embedded.width, 340 / embedded.height);
        const w = embedded.width * scale;
        const h = embedded.height * scale;
        ensureSpace(h + 10);
        page.drawImage(embedded, { x: margin, y: y - h, width: w, height: h });
        y -= h + 12;
      } catch {
        parsed.unsupportedNotes.push("One embedded image could not be decoded into PDF format.");
      }
      continue;
    }

    if (blk.kind === "table") {
      const colCount = Math.max(1, ...blk.rows.map((r) => r.length));
      const colWidth = maxWidth / colCount;
      const fontSize = 9.5;
      const cellPad = 5;

      for (let rIdx = 0; rIdx < blk.rows.length; rIdx++) {
        const row = blk.rows[rIdx]!;
        const cellLines = Array.from({ length: colCount }, (_, cIdx) =>
          wrapTextToWidth(row[cIdx] ?? "", rIdx === 0 ? bold : regular, fontSize, colWidth - cellPad * 2),
        );
        const maxLines = Math.max(1, ...cellLines.map((cl) => cl.length));
        const rowH = maxLines * 13 + cellPad * 2;
        ensureSpace(rowH + 4);

        for (let cIdx = 0; cIdx < colCount; cIdx++) {
          const x = margin + cIdx * colWidth;
          page.drawRectangle({
            x,
            y: y - rowH,
            width: colWidth,
            height: rowH,
            color: rIdx === 0 ? rgb(0.94, 0.96, 0.99) : rgb(1, 1, 1),
            borderColor: rgb(0.78, 0.81, 0.86),
            borderWidth: 0.6,
          });
          const lines = cellLines[cIdx] ?? [];
          lines.forEach((ln, li) => {
            page.drawText(ln, {
              x: x + cellPad,
              y: y - cellPad - 9.5 - li * 13,
              size: fontSize,
              font: rIdx === 0 ? bold : regular,
              color: rgb(0.1, 0.12, 0.16),
            });
          });
        }
        y -= rowH;
      }
      y -= 10;
      continue;
    }

    const isHeading1 = blk.kind === "heading1";
    const isHeading2 = blk.kind === "heading2";
    const isHeading3 = blk.kind === "heading3";
    const isList = blk.kind === "list_item";

    const fontSize = isHeading1 ? 18 : isHeading2 ? 14 : isHeading3 ? 12 : 10.5;
    const lineHeight = Math.round(fontSize * 1.45);
    const font = isHeading1 || isHeading2 || isHeading3 || blk.bold ? bold : blk.italic ? italic : regular;
    const indent = isList ? 14 : 0;
    const textBody = isList ? `${blk.listMarker ?? "*"} ${blk.text}` : blk.text;
    const wrapped = wrapTextToWidth(textBody, font, fontSize, maxWidth - indent);

    if (isHeading1 || isHeading2) y -= 6;
    for (const ln of wrapped) {
      ensureSpace(lineHeight);
      page.drawText(ln, {
        x: margin + indent,
        y: y - fontSize,
        size: fontSize,
        font,
        color: isHeading1 ? rgb(0.06, 0.09, 0.16) : rgb(0.12, 0.15, 0.2),
      });
      y -= lineHeight;
    }
    y -= isHeading1 ? 6 : 4;
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  return {
    ok: true,
    bytes: outBytes,
    pageCount: doc.getPageCount(),
    parsed,
  };
}

export interface ExtractedDocxParagraph {
  text: string;
  isHeading?: boolean;
}

export interface ExtractedPdfPageForDocx {
  pageNumber: number;
  paragraphs: ExtractedDocxParagraph[];
}

/**
 * Generates a clean, valid OOXML .docx archive from structured paragraphs per page.
 */
export async function buildDocxFromPages(
  pages: ExtractedPdfPageForDocx[],
  options: { title?: string; insertPageBreaks?: boolean } = {},
): Promise<Uint8Array> {
  const zip = new JSZip();

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );

  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );

  zip.file(
    "word/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:sz w:val="26"/></w:rPr>
  </w:style>
</w:styles>`,
  );

  const paraXml: string[] = [];
  if (options.title) {
    paraXml.push(
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${escapeXml(options.title)}</w:t></w:r></w:p>`,
    );
  }

  pages.forEach((pg, idx) => {
    if (idx > 0 && options.insertPageBreaks) {
      paraXml.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
    }
    if (pg.paragraphs.length === 0) {
      paraXml.push(
        `<w:p><w:r><w:rPr><w:i/></w:rPr><w:t>[Page ${pg.pageNumber}: No selectable embedded text — page may be scanned image]</w:t></w:r></w:p>`,
      );
      return;
    }
    for (const p of pg.paragraphs) {
      const styleTag = p.isHeading ? `<w:pPr><w:pStyle w:val="Heading2"/></w:pPr>` : "";
      paraXml.push(
        `<w:p>${styleTag}<w:r><w:t xml:space="preserve">${escapeXml(p.text)}</w:t></w:r></w:p>`,
      );
    }
  });

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paraXml.join("\n    ")}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`,
  );

  return await zip.generateAsync({ type: "uint8array" });
}
